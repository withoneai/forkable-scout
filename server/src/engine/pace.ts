// Pacing: how fast Scout calls each app.
//
// Three things keep a run under an app's limits, all before a call goes out:
// - a cap on calls in flight at once per app (free plans dislike bursts);
// - a requests-a-minute budget per account and endpoint, over a rolling 60 seconds, for apps
//   whose plans count calls a minute (Firecrawl: 10 a minute on the free plan, per endpoint);
// - after an app says "too many requests" anyway, a shared pause until the time it asked for.
// A call that has to wait simply waits its turn. Nothing fails because of pacing.
//
// No database: everything here lives as long as the server. The clock is injected so the
// tests run in virtual time.

export const WINDOW_MS = 60_000;

export interface Clock { now(): number; sleep(ms: number): Promise<void> }
export const realClock: Clock = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms))) };

/**
 * Calls a minute each budgeted endpoint allows on the app's lowest plan, from the app's own docs.
 * Firecrawl (docs.firecrawl.dev/rate-limits): free plan 10 a minute for /scrape, /map and /search,
 * each counted on its own; paid plans start at Hobby, 100 a minute. Other apps are not budgeted:
 * their documented limits are far above what Scout's in-flight caps can reach, or not published.
 */
export const PLAN_LIMITS: Record<string, number> = { "firecrawl:scrape": 10, "firecrawl:map": 10, "firecrawl:search": 10 };
export const FIRECRAWL_PAID_LIMIT = 100;

/** The pace Scout keeps under a limit: one under a small limit (10 → 9), 90% of a large one. */
export const paceFor = (limit: number) => Math.max(1, limit <= 20 ? limit - 1 : Math.floor(limit * 0.9));

/**
 * A rolling 60-second budget per key. Each call reserves the next start time that keeps at most
 * `perMinute` starts in any 60 seconds, in the order calls asked (first come, first served).
 */
export class Budget {
  private starts = new Map<string, number[]>();
  constructor(private clock: Clock = realClock) {}
  /** The start time for one more call under `perMinute`. Recorded at once, so callers never race. */
  reserve(key: string, perMinute: number): number {
    const now = this.clock.now();
    const list = (this.starts.get(key) ?? []).filter((t) => t > now - WINDOW_MS);
    const n = Math.max(1, Math.floor(perMinute));
    let at = Math.max(now, list[list.length - 1] ?? 0);
    if (list.length >= n) at = Math.max(at, list[list.length - n]! + WINDOW_MS);
    list.push(at);
    this.starts.set(key, list);
    return at;
  }
  /** Waits for this call's turn. Returns how long it waited, in ms. */
  async take(key: string, perMinute: number): Promise<number> {
    const at = this.reserve(key, perMinute);
    const wait = at - this.clock.now();
    if (wait > 0) await this.clock.sleep(wait);
    return Math.max(0, wait);
  }
}

/** What an app's refusal says about its limit. */
export interface RateInfo { consumed: number | null; remaining: number | null; retryAfter: number | null; limit: number | null }

/**
 * Reads a rate-limit refusal. Firecrawl's 429 says "Rate limit exceeded. Consumed (req/min): 11,
 * Remaining (req/min): 0. Upgrade your plan ... or please retry after 41s, resets at ..." (and
 * `retry_after_seconds` in newer answers). A refused call is counted, so the limit is at most
 * Consumed − 1 when nothing remains. Returns null when the text is not a rate limit.
 */
export function parseRateLimit(status: number, text: string): RateInfo | null {
  if (status !== 429 && !/rate limit|too many requests/i.test(text)) return null;
  const n = (re: RegExp) => { const m = text.match(re); return m ? Number(m[1]) : null; };
  const consumed = n(/consumed\s*\(req\/min\)\s*:\s*(\d+)/i);
  const remaining = n(/remaining\s*\(req\/min\)\s*:\s*(\d+)/i);
  const retryAfter = n(/"retry_after_seconds"\s*:\s*(\d+)/i) ?? n(/retry after (\d+)\s*s/i) ?? n(/(\d+)\s*seconds?/i);
  const limit = consumed != null && consumed > 1 && (remaining ?? 0) === 0 ? consumed - 1 : null;
  return { consumed, remaining, retryAfter, limit };
}

/**
 * Firecrawl's plan from GET /v2/team/credit-usage: `billingPeriodStart` is null on the free plan
 * (10 a minute) and a date on a paid one (at least 100 a minute). Null when the answer is unreadable.
 */
export function firecrawlPlanLimit(data: unknown): number | null {
  const d = (data as { data?: { billingPeriodStart?: unknown } } | null)?.data;
  if (!d || !("billingPeriodStart" in d)) return null;
  return d.billingPeriodStart == null ? PLAN_LIMITS["firecrawl:scrape"]! : FIRECRAWL_PAID_LIMIT;
}

/**
 * The limit each account works under, learned while Scout runs. A refusal is the best evidence
 * (it states the count), so it wins over the plan; refusals in the same minute keep the lowest.
 */
export class Limits {
  private learned = new Map<string, { limit: number; from: "refusal" | "plan"; at: number }>();
  constructor(private clock: Clock = realClock) {}
  /** The limit for this key: learned, else the endpoint's documented lowest plan, else none. */
  limitOf(key: string, bucket: string): number | null { return this.learned.get(key)?.limit ?? PLAN_LIMITS[bucket] ?? null; }
  fromRefusal(key: string, limit: number) {
    const now = this.clock.now();
    const was = this.learned.get(key);
    const next = was?.from === "refusal" && now - was.at < WINDOW_MS ? Math.min(was.limit, limit) : limit;
    this.learned.set(key, { limit: Math.max(1, next), from: "refusal", at: now });
  }
  fromPlan(key: string, limit: number) {
    if (this.learned.get(key)?.from === "refusal") return;
    this.learned.set(key, { limit, from: "plan", at: this.clock.now() });
  }
}

/** The calm line a run shows while Scout paces an app. */
export function paceText(app: string, bucket: string | null, limit: number | null): string {
  const kind = bucket?.split(":")[1];
  const what = limit == null ? "takes only so many calls a minute"
    : kind === "scrape" ? `reads ${limit} pages a minute`
    : kind === "map" ? `maps ${limit} sites a minute`
    : kind === "search" ? `runs ${limit} searches a minute`
    : `takes ${limit} calls a minute`;
  return `${app}'s plan ${what}, so Scout is pacing itself.`;
}

export interface PaceOpts {
  /** The budget's key: one account and one endpoint. */
  key: string;
  /** Calls a minute to keep to, read at each call (it changes as Scout learns the real limit). */
  perMinute: () => number;
  /** Told how long a call waited for its turn. */
  onWait?: (ms: number) => void;
}

/** The in-flight caps, the budgets and the shared pauses, on one clock. */
export class Pacer {
  readonly budget: Budget;
  private inflight = new Map<string, number>();
  private queue = new Map<string, (() => void)[]>();
  private pausedUntil = new Map<string, number>();
  /** Even spacing for an app with no budget, learned from its first refusal. */
  private spacing = new Map<string, number>();
  private nextStart = new Map<string, number>();
  constructor(private caps: Record<string, number>, private clock: Clock = realClock) { this.budget = new Budget(clock); }

  /** Every caller of this app waits until then. Returns the pause's end. */
  pause(platform: string, until: number): number {
    if ((this.pausedUntil.get(platform) ?? 0) < until) this.pausedUntil.set(platform, until);
    return this.pausedUntil.get(platform)!;
  }
  /** Spread this app's calls at least `ms` apart from now on (apps without a budget). */
  space(platform: string, ms: number) { this.spacing.set(platform, Math.max(this.spacing.get(platform) ?? 0, ms)); }

  private async unpaused(platform: string) {
    for (let until = this.pausedUntil.get(platform) ?? 0; until > this.clock.now(); until = this.pausedUntil.get(platform) ?? 0) await this.clock.sleep(until - this.clock.now() + 50);
  }

  async gate<T>(platform: string, fn: () => Promise<T>, pace?: PaceOpts): Promise<T> {
    const max = this.caps[platform] ?? 3;
    await this.unpaused(platform);
    // A slot in flight first, then the turn in the minute: a call that holds a turn always starts on it.
    while ((this.inflight.get(platform) ?? 0) >= max) await new Promise<void>((r) => this.queue.set(platform, [...(this.queue.get(platform) ?? []), r]));
    this.inflight.set(platform, (this.inflight.get(platform) ?? 0) + 1);
    try {
      if (pace) {
        let waited = 0;
        for (;;) {
          waited += await this.budget.take(pace.key, pace.perMinute());
          // Paused while waiting (a refusal came back): wait it out, then take a fresh turn.
          if ((this.pausedUntil.get(platform) ?? 0) <= this.clock.now()) break;
          const t0 = this.clock.now();
          await this.unpaused(platform);
          waited += this.clock.now() - t0;
        }
        if (waited > 0) pace.onWait?.(waited);
      } else {
        const gap = this.spacing.get(platform) ?? 0;
        if (gap) {
          const at = Math.max(this.clock.now(), this.nextStart.get(platform) ?? 0);
          this.nextStart.set(platform, at + gap);
          if (at > this.clock.now()) await this.clock.sleep(at - this.clock.now());
        }
      }
      return await fn();
    } finally {
      this.inflight.set(platform, (this.inflight.get(platform) ?? 1) - 1);
      const w = this.queue.get(platform) ?? [];
      w.shift()?.();
      this.queue.set(platform, w);
    }
  }
}
