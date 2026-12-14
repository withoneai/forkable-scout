// Pacing, in virtual time: node --import tsx --test src/engine/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Budget, Limits, Pacer, WINDOW_MS, firecrawlPlanLimit, paceFor, paceText, parseRateLimit, type Clock } from "./pace.js";

/** A clock that only moves when every pending promise has settled and a timer is next. */
class FakeClock implements Clock {
  t = 0;
  private timers: { at: number; r: () => void }[] = [];
  now = () => this.t;
  sleep = (ms: number) => new Promise<void>((r) => { this.timers.push({ at: this.t + Math.max(0, ms), r }); });
  private async settle() { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); }
  async runUntil<T>(p: Promise<T>): Promise<T> {
    let done = false;
    p.then(() => { done = true; }, () => { done = true; });
    await this.settle();
    while (!done) {
      this.timers.sort((a, b) => a.at - b.at);
      const next = this.timers.shift();
      if (!next) throw new Error("nothing left to wait for, but the work is not done");
      this.t = Math.max(this.t, next.at);
      next.r();
      await this.settle();
    }
    return p;
  }
}

/** The most starts in any 60-second window [t, t + 60 s). */
const busiestMinute = (starts: number[]) => Math.max(...starts.map((t) => starts.filter((s) => s >= t && s < t + WINDOW_MS).length));

describe("Budget (rolling 60 s)", () => {
  it("lets 9 through at once, then one more each time the oldest leaves the window", () => {
    const clock = new FakeClock();
    const b = new Budget(clock);
    const at = Array.from({ length: 25 }, () => b.reserve("u:firecrawl:scrape", 9));
    assert.deepEqual(at.slice(0, 9), Array(9).fill(0));
    assert.equal(at[9], WINDOW_MS);
    assert.equal(at[18], 2 * WINDOW_MS);
    assert.ok(busiestMinute(at) <= 9);
    for (let i = 1; i < at.length; i++) assert.ok(at[i]! >= at[i - 1]!, "first come, first served");
  });

  it("forgets starts older than a minute", () => {
    const clock = new FakeClock();
    const b = new Budget(clock);
    for (let i = 0; i < 9; i++) b.reserve("k", 9);
    clock.t = WINDOW_MS + 1;
    assert.equal(b.reserve("k", 9), WINDOW_MS + 1);
  });

  it("keeps each account and endpoint apart", () => {
    const b = new Budget(new FakeClock());
    for (let i = 0; i < 9; i++) b.reserve("a:firecrawl:scrape", 9);
    assert.equal(b.reserve("a:firecrawl:map", 9), 0);
    assert.equal(b.reserve("b:firecrawl:scrape", 9), 0);
    assert.equal(b.reserve("a:firecrawl:scrape", 9), WINDOW_MS);
  });
});

describe("Pacer.gate", () => {
  it("spaces a burst of 25 Firecrawl reads at 9 or fewer a rolling minute, none fail", async () => {
    const clock = new FakeClock();
    const pacer = new Pacer({ firecrawl: 2 }, clock);
    // A fake Firecrawl free plan: 10 a minute in fixed windows from the first call, 429 past that.
    let windowStart = -Infinity, used = 0, refused = 0, inFlight = 0, maxInFlight = 0;
    const starts: number[] = [];
    const firecrawl = async () => {
      const t = clock.now();
      starts.push(t);
      if (t >= windowStart + WINDOW_MS) { windowStart = t; used = 0; }
      if (++used > 10) { refused++; return 429; }
      inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
      await clock.sleep(1500 + (starts.length % 4) * 700); // a page takes 1.5 to 3.6 s
      inFlight--;
      return 200;
    };
    let waits = 0;
    const pace = { key: "usr:conn:firecrawl:scrape", perMinute: () => paceFor(10), onWait: () => { waits++; } };
    const results = await clock.runUntil(Promise.all(Array.from({ length: 25 }, () => pacer.gate("firecrawl", firecrawl, pace))));
    console.log(`25 calls: starts (s) ${starts.map((t) => (t / 1000).toFixed(1)).join(", ")}`);
    console.log(`busiest rolling minute: ${busiestMinute(starts)} calls; refused: ${refused}; most in flight: ${maxInFlight}; finished at ${(clock.now() / 1000).toFixed(1)} s`);
    assert.equal(results.length, 25);
    assert.ok(results.every((s) => s === 200), "nothing refused");
    assert.equal(refused, 0);
    assert.ok(busiestMinute(starts) <= 9);
    assert.ok(maxInFlight <= 2);
    assert.ok(waits > 0, "calls waited their turn");
  });

  it("follows a lower limit learned mid-burst", async () => {
    const clock = new FakeClock();
    const pacer = new Pacer({ firecrawl: 2 }, clock);
    const limits = new Limits(clock);
    const key = "usr:conn:firecrawl:scrape";
    limits.fromRefusal(key, 5);
    const starts: number[] = [];
    const pace = { key, perMinute: () => paceFor(limits.limitOf(key, "firecrawl:scrape")!) };
    await clock.runUntil(Promise.all(Array.from({ length: 12 }, () => pacer.gate("firecrawl", async () => { starts.push(clock.now()); await clock.sleep(1000); }, pace))));
    assert.ok(busiestMinute(starts) <= 4);
  });

  it("starts nothing while the app is paused", async () => {
    const clock = new FakeClock();
    const pacer = new Pacer({ firecrawl: 2 }, clock);
    const starts: number[] = [];
    const pace = { key: "k", perMinute: () => 9 };
    const run = () => pacer.gate("firecrawl", async () => { starts.push(clock.now()); await clock.sleep(1000); }, pace);
    const first = Promise.all(Array.from({ length: 3 }, run));
    pacer.pause("firecrawl", 30_000);
    await clock.runUntil(Promise.all([first, ...Array.from({ length: 10 }, run)]));
    assert.ok(starts.every((t) => t >= 30_000), `starts ${starts}`);
    assert.ok(busiestMinute(starts) <= 9);
  });
});

describe("learning the limit", () => {
  const incident = "Rate limit exceeded. Consumed (req/min): 11, Remaining (req/min): 0. Upgrade your plan at https://www.firecrawl.dev/app/pricing for increased rate limits or please retry after 41s, resets at Mon Dec 14 2026 10:02:13 GMT+0000";

  it("reads Firecrawl's 429", () => {
    assert.deepEqual(parseRateLimit(429, incident), { consumed: 11, remaining: 0, retryAfter: 41, limit: 10 });
    assert.equal(parseRateLimit(429, JSON.stringify({ success: false, error: "Rate limit exceeded. Please retry after 42s", retry_after_seconds: 42 }))?.retryAfter, 42);
  });

  it("is not fooled by other errors, and copes with a bare 429", () => {
    assert.equal(parseRateLimit(500, "Internal server error"), null);
    assert.equal(parseRateLimit(402, "Insufficient credits"), null);
    assert.deepEqual(parseRateLimit(429, ""), { consumed: null, remaining: null, retryAfter: null, limit: null });
  });

  it("lowers and raises the budget from refusals and the plan", () => {
    const clock = new FakeClock();
    const l = new Limits(clock);
    const k = "u:c:firecrawl:scrape";
    assert.equal(l.limitOf(k, "firecrawl:scrape"), 10, "the free plan's 10 by default");
    assert.equal(paceFor(10), 9);
    assert.equal(l.limitOf("u:c:exa", "exa"), null, "apps without a documented per-minute plan limit are not budgeted");
    l.fromPlan(k, firecrawlPlanLimit({ success: true, data: { remainingCredits: 9000, planCredits: 100000, billingPeriodStart: "2026-12-01T00:00:00Z" } })!);
    assert.equal(l.limitOf(k, "firecrawl:scrape"), 100, "a paid plan raises it");
    assert.equal(paceFor(100), 90);
    l.fromRefusal(k, 50);
    l.fromRefusal(k, 51); // a second refusal in the same minute counted one more call
    assert.equal(l.limitOf(k, "firecrawl:scrape"), 50, "a refusal states the real count; the lowest in a minute wins");
    l.fromPlan(k, 100);
    assert.equal(l.limitOf(k, "firecrawl:scrape"), 50, "the plan never overrides a refusal");
    clock.t += WINDOW_MS;
    l.fromRefusal(k, 500);
    assert.equal(l.limitOf(k, "firecrawl:scrape"), 500, "a later refusal stating a higher count raises it");
  });

  it("reads Firecrawl's plan", () => {
    assert.equal(firecrawlPlanLimit({ success: true, data: { remainingCredits: 400, planCredits: 500, billingPeriodStart: null, billingPeriodEnd: null } }), 10);
    assert.equal(firecrawlPlanLimit({ success: false, error: "Could not find credit usage information" }), null);
    assert.equal(firecrawlPlanLimit("not json"), null);
  });

  it("says it calmly", () => {
    assert.equal(paceText("Firecrawl", "firecrawl:scrape", 10), "Firecrawl's plan reads 10 pages a minute, so Scout is pacing itself.");
    assert.equal(paceText("Apollo", null, null), "Apollo's plan takes only so many calls a minute, so Scout is pacing itself.");
  });
});
