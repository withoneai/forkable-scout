// A run: understand → find companies → read each site → judge each against the rules.
// People and emails are a second step the person starts ("Find people"), because that is
// where scarce credits (Apollo, Hunter) are spent. Checks follow automatically, and only for
// emails the source did not already verify.

import { randomBytes } from "node:crypto";
import { AIUnavailable, askJson, claudeHealth } from "../claude.js";
import { one, q } from "../db.js";
import { connections } from "../one.js";
import { appsFor, checkEmail, domainOf, findCompanies, findPeople, readSite, vendorPattern, type Candidate, type Ctx, type Page, type Vendor } from "./apps.js";
import { DEFAULT_PROVIDER, JUDGE_SYSTEM, QUERIES_SYSTEM, judgeUser, type ExtractSpec, type ProviderSpec, type Verdict } from "./prompts.js";
import { aiColumns, columnsOf, extraFor, fillCompany, mergeAnswers, type Column, type CompanyRow } from "./columns.js";

export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url")}`;

export interface HuntRow {
  id: string; user_id: string; name: string; prompt: string; countries: string[]; stages: string[];
  employees_min: number | null; employees_max: number | null; must_haves: string[]; nice_to_haves: string[];
  titles: string[]; leave_out: string[]; queries: string[]; max_companies: number;
  must_labels: string[]; provider: ProviderSpec | null; extract: ExtractSpec[]; page_hints: string[];
  columns: Column[] | null; hidden_cols: string[];
}

const running = new Map<string, { stop: boolean }>();
export const isRunning = (runId: string) => running.has(runId);

async function bump(runId: string, field: string, by = 1) {
  await q(`update runs set ${field} = ${field} + $2 where id = $1`, [runId, by]);
}
const setRun = (runId: string, patch: Record<string, unknown>) => {
  const keys = Object.keys(patch);
  return q(`update runs set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1`, [runId, ...keys.map((k) => patch[k])]);
};

async function pool<T>(items: T[], size: number, fn: (t: T) => Promise<void>, stop: () => boolean) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length && !stop()) await fn(items[i++]!);
  }));
}

// ---------- stage filters ----------

const STAGE_OF: [RegExp, string][] = [
  [/pre[- ]?seed/i, "Pre-seed"], [/seed|angel/i, "Seed"], [/series a\b/i, "Series A"], [/series b\b/i, "Series B"],
  [/series c\b/i, "Series C"], [/series [d-z]\b|growth|late/i, "Series D+"], [/ipo|public/i, "Public"],
];
export const stageOf = (round: string | null) => (round ? STAGE_OF.find(([re]) => re.test(round))?.[1] ?? round : null);

function filterOut(h: HuntRow, c: Candidate): string | null {
  if (h.leave_out.some((d) => c.domain === d || c.domain.endsWith(`.${d}`))) return "On your leave-out list";
  if (h.countries.length && c.country && !h.countries.some((x) => x.toLowerCase() === c.country!.toLowerCase())) return `Based in ${c.country}`;
  if (h.employees_min != null && c.headcount != null && c.headcount < h.employees_min) return `${c.headcount} people, below ${h.employees_min}`;
  if (h.employees_max != null && c.headcount != null && c.headcount > h.employees_max) return `${c.headcount} people, above ${h.employees_max}`;
  const st = stageOf(c.lastRound);
  if (h.stages.length && st && !h.stages.includes(st)) return `${st}, not in your stages`;
  return null;
}

// ---------- vendor proof from links (no AI needed) ----------

/** A provider named by the site's own links (e.g. a "Powered by Plaid" link). The company's own domain never counts. */
function vendorFromLinks(pages: Page[], vendors: Vendor[], self: string): { vendor: string; url: string } | null {
  for (const v of vendors) {
    const re = vendorPattern(v);
    if (!re) continue;
    for (const p of pages) for (const l of p.links) { const host = domainOf(l); if (host && host !== self && !host.endsWith(`.${self}`) && re.test(host)) return { vendor: v.name, url: l }; }
  }
  return null;
}

/** The hunt's vendor list, minus the company being judged (a hunt for Plaid's rivals finds Plaid too). */
const othersThan = (vendors: Vendor[], self: string) => vendors.filter((v) => !v.domains.some((d) => d === self || self.endsWith(`.${d}`)));

/**
 * Claude may name a provider the hunt's list did not have. Add it (with its domain), so every
 * company read after this one is also checked for it in links and page code.
 */
async function learnVendor(huntId: string, provider: ProviderSpec, found: Verdict["provider"]) {
  const name = found?.name?.trim().replace(/,?\s+(inc|llc|ltd|corp|corporation|co|gmbh)\.?$/i, "");
  if (!name || /^(in-house|not seen|none|unknown)$/i.test(name)) return;
  const domain = found?.domain?.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "") ?? null;
  const okDomain = domain && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ? domain : null;
  const norm = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, "");
  const known = provider.known.find((k) => norm(k.name) === norm(name) || norm(k.name).startsWith(norm(name)) || norm(name).startsWith(norm(k.name)));
  if (known) { if (!okDomain || known.domains.includes(okDomain)) return; known.domains.push(okDomain); }
  else provider.known.push({ name: name.slice(0, 60), domains: okDomain ? [okDomain] : [] });
  await q("update hunts set provider = $2 where id = $1", [huntId, JSON.stringify(provider)]);
}

// ---------- the run ----------

export async function startRun(userId: string, huntId: string): Promise<string> {
  const existing = await one<{ id: string }>("select id from runs where hunt_id = $1 and status = 'running' limit 1", [huntId]);
  if (existing) return existing.id;
  const id = newId("run");
  await q("insert into runs (id, hunt_id, user_id, status, phase) values ($1,$2,$3,'running','understand')", [id, huntId, userId]);
  const flag = { stop: false };
  running.set(id, flag);
  void execute(userId, huntId, id, flag).finally(() => running.delete(id));
  return id;
}

export function stopRun(runId: string) {
  const f = running.get(runId);
  if (f) f.stop = true;
}

async function execute(userId: string, huntId: string, runId: string, flag: { stop: boolean }) {
  const notes: string[] = [];
  let aiDown: AIUnavailable | null = null;
  const ctx: Ctx = { userId, runId, conns: [], note: (l) => { notes.push(l); void setRun(runId, { note: notes.slice(-3).join(" · ") }); },
    waiting: (app, until) => { void setRun(runId, { wait_app: app, wait_until: until }); } };
  try {
    // Known to be signed out or over its limit: say so now, before spending any app credits.
    const ai = claudeHealth();
    if (ai.checked && !ai.ok) throw new AIUnavailable(ai.issue ?? `${ai.name} can't answer right now.`);
    ctx.conns = await connections(userId);
    const h = (await one<HuntRow>("select * from hunts where id = $1", [huntId]))!;
    const provider: ProviderSpec = h.provider ?? structuredClone(DEFAULT_PROVIDER);
    const cols = aiColumns(columnsOf(h));

    // 1. understand: search queries from the sentence (once per hunt)
    let queries = h.queries;
    if (!queries.length) {
      const r = await askJson<{ queries: string[] }>(QUERIES_SYSTEM, `Find: ${h.prompt}\nMust: ${h.must_haves.join("; ")}`);
      queries = (r.queries ?? []).slice(0, 5);
      await q("update hunts set queries = $2 where id = $1", [huntId, queries]);
    }

    // 2. find
    await setRun(runId, { phase: "find" });
    if (!appsFor(ctx, "find").length) throw new Error("Connect an app that can find companies, such as Exa, in One.");
    const seen = new Set((await q<{ domain: string }>("select domain from companies where hunt_id = $1", [huntId])).rows.map((r) => r.domain));
    const pool0: Candidate[] = [];
    const perQuery = Math.max(10, Math.min(25, Math.ceil((h.max_companies * 3) / queries.length)));
    for (const query of queries) {
      if (flag.stop) break;
      const found = await findCompanies(ctx, query, perQuery);
      await bump(runId, "searched");
      for (const c of found ?? []) if (!seen.has(c.domain) && !pool0.some((p) => p.domain === c.domain)) pool0.push(c);
    }
    // Known facts that match the filters first, unknown next; filtered-out companies are recorded with the reason.
    const matchScore = (c: Candidate) => (h.stages.length && stageOf(c.lastRound) && h.stages.includes(stageOf(c.lastRound)!) ? 2 : 0) + (c.headcount != null ? 1 : 0) + (c.fundingTotal ? 1 : 0);
    const fresh: Candidate[] = [];
    for (const c of pool0.sort((a, b) => matchScore(b) - matchScore(a))) {
      const out = filterOut(h, c);
      if (!out && fresh.length >= h.max_companies) continue;
      seen.add(c.domain);
      await q(`insert into companies (id, hunt_id, run_id, user_id, domain, name, url, description, founded, headcount, city, country, funding_total, last_round, last_round_date, status, left_out_reason)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) on conflict (hunt_id, domain) do nothing`,
        [newId("co"), huntId, runId, userId, c.domain, c.name, c.url, c.description, c.founded, c.headcount, c.city, c.country, c.fundingTotal, c.lastRound, c.lastRoundDate, out ? "left_out" : "found", out]);
      await bump(runId, "found");
      if (out) await bump(runId, "left_out");
      else fresh.push(c);
    }

    // 3 + 4. read and judge, four at a time
    await setRun(runId, { phase: "read" });
    await pool(fresh, 4, async (c) => {
      const row = await one<{ id: string }>("select id from companies where hunt_id = $1 and domain = $2", [huntId, c.domain]);
      if (!row) return;
      await q("update companies set status = 'reading', updated_at = now() where id = $1", [row.id]);
      const { pages, vendor } = await readSite(ctx, c.url, h.page_hints ?? [], othersThan(provider.known, c.domain));
      for (const p of pages) await q("insert into pages (url, markdown, links) values ($1,$2,$3) on conflict (url) do update set markdown = excluded.markdown, links = excluded.links, fetched_at = now()", [p.url, p.markdown, JSON.stringify(p.links.slice(0, 400))]);
      await bump(runId, "read");
      await q("update companies set status = 'judging', updated_at = now() where id = $1", [row.id]);
      try {
        const v = await askJson<Verdict>(JUDGE_SYSTEM, judgeUser(c, pages, h.must_haves, h.nice_to_haves, provider, cols));
        const said0 = v.provider?.name && !/^(not seen|none|unknown|n\/a)$/i.test(v.provider.name) ? v.provider : null;
        // A company that is itself a provider in this category (Flinks in a bank-data hunt) runs its own.
        const isSelf = (p: NonNullable<Verdict["provider"]>) => (p.domain && (p.domain === c.domain || c.domain.endsWith(`.${p.domain}`))) || p.name?.toLowerCase().replace(/[^a-z0-9]/g, "") === c.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        const said = said0 && isSelf(said0) ? { ...said0, name: "Their own" } : said0;
        const linkProof = vendorFromLinks(pages, othersThan(provider.known, c.domain), c.domain) ?? (vendor ? { vendor: vendor.name, url: vendor.url, code: true } : null);
        const built = linkProof && (!said || /^(in-house|their own)$/i.test(said.name ?? "")) ? { name: linkProof.vendor, quote: "code" in linkProof ? `Their site loads ${linkProof.vendor}'s code` : "Their site links to it", url: linkProof.url }
          : { name: said?.name ?? "Not seen", quote: said?.quote ?? null, url: said?.url ?? null };
        if (said && said.name !== "Their own") for (const name of (said.name ?? "").split(/\s*,\s*|\s+and\s+/)) await learnVendor(huntId, provider, { ...said, name, domain: said.name?.includes(",") ? null : said.domain });
        v.rules = (Array.isArray(v.rules) ? v.rules : []).map((r) => ({ ...r, rule: String(r.rule ?? "").replace(/^\s*(MUST|NICE)\s*:\s*/i, "") }));
        const must = v.rules.slice(0, h.must_haves.length);
        const status = must.some((r) => r.verdict === "fail") ? "left_out" : must.every((r) => r.verdict === "pass") ? "passed" : "unclear";
        const reason = status === "left_out" ? `Fails: ${must.find((r) => r.verdict === "fail")!.rule}` : null;
        const extras = mergeAnswers([], cols, v.extract, "pages");
        await q(`update companies set status = $2, sells = $3, built_with = $4, built_with_quote = $5, built_with_url = $6,
                 rules = $7, why = $8, fit = $9, left_out_reason = $10, extras = $11, updated_at = now() where id = $1`,
          [row.id, status, v.sells ?? null, built.name, built.quote ?? null, built.url ?? null,
           JSON.stringify(v.rules ?? []), v.why ?? null, clamp(v.fit), reason, JSON.stringify(extras)]);
        await bump(runId, status === "passed" ? "passed" : status === "left_out" ? "left_out" : "unclear");
      } catch (err) {
        await q("update companies set status = 'error', left_out_reason = $2, updated_at = now() where id = $1", [row.id, String((err as Error).message).slice(0, 200)]);
        // Claude Code is signed out or out of plan: stop now, instead of spending app credits on pages nobody can judge.
        if (err instanceof AIUnavailable) { aiDown = err; flag.stop = true; }
      }
    }, () => flag.stop);

    if (aiDown) throw aiDown;
    // Your columns: fill what the pages read so far left empty, for these companies and the ones found before.
    if (!flag.stop) await fillAll(ctx, huntId, runId, flag, { retry: false });
    await setRun(runId, { phase: "done", status: flag.stop ? "stopped" : "done", finished_at: new Date(), wait_until: null, wait_app: null });
  } catch (err) {
    await setRun(runId, { status: "failed", error: (err as Error).message.slice(0, 400), finished_at: new Date() });
  }
}

// ---------- your columns ----------

/**
 * Fill the empty cells of your AI columns for every company that passed or is unclear. A cell
 * never asked about is answered from the pages Scout already read; a cell those pages do not
 * answer gets one research pass (one more page from their site). `retry` also re-researches
 * cells an earlier pass could not answer ("Fill empty cells").
 */
async function fillGaps(ctx: Ctx, huntId: string, runId: string, flag: { stop: boolean }, o: { colIds?: string[] | null; retry: boolean }): Promise<boolean> {
  const h = (await one<HuntRow>("select * from hunts where id = $1", [huntId]))!;
  const cols = aiColumns(columnsOf(h)).filter((c) => !o.colIds?.length || o.colIds.includes(c.id));
  if (!cols.length) return false;
  const rows = (await q<CompanyRow>(`select id, domain, name, url, description, headcount, founded, city, country, last_round, last_round_date, extras
    from companies where hunt_id = $1 and status in ('passed','unclear') order by fit desc nulls last`, [huntId])).rows;
  const work = rows.map((r) => {
    const targets = cols.filter((c) => { const e = extraFor(r.extras, c); return !e || (!e.value && (o.retry || e.tried !== "research")); });
    const askPages = targets.filter((c) => { const e = extraFor(r.extras, c); return !e || o.retry; });
    return { r, targets, askPages };
  }).filter((w) => w.targets.length);
  if (!work.length) return false;
  const labels = cols.filter((c) => work.some((w) => w.targets.includes(c))).map((c) => c.label);
  await setRun(runId, { phase: "fill", fill_label: labels.join(", ").slice(0, 120), fill_total: work.length, filled: 0 });
  let down: AIUnavailable | null = null;
  await pool(work, 3, async (w) => {
    try { await fillCompany(ctx, w.r, w.targets, w.askPages, true); }
    catch (err) { if (err instanceof AIUnavailable) { down = err; flag.stop = true; } else ctx.note(`${w.r.name}: ${(err as Error).message.slice(0, 120)}`); }
    await bump(runId, "filled");
  }, () => flag.stop);
  if (down) throw down;
  return true;
}

/** Fill until nothing is left: a column added while this job ran is filled before it ends. */
async function fillAll(ctx: Ctx, huntId: string, runId: string, flag: { stop: boolean }, first: { colIds?: string[] | null; retry: boolean }) {
  await fillGaps(ctx, huntId, runId, flag, first);
  for (let i = 0; i < 4 && !flag.stop; i++) if (!(await fillGaps(ctx, huntId, runId, flag, { retry: false }))) break;
}

/** Fill a column now (just added, its question changed, or "Fill empty cells"). One job per hunt at a time. */
export async function startFill(userId: string, huntId: string, colIds: string[] | null, retry: boolean): Promise<{ runId: string; queued: boolean }> {
  const existing = await one<{ id: string }>("select id from runs where hunt_id = $1 and status = 'running' limit 1", [huntId]);
  if (existing) return { runId: existing.id, queued: true };
  const id = newId("run");
  await q("insert into runs (id, hunt_id, user_id, status, phase, kind) values ($1,$2,$3,'running','fill','fill')", [id, huntId, userId]);
  const flag = { stop: false };
  running.set(id, flag);
  void (async () => {
    const notes: string[] = [];
    const ctx: Ctx = { userId, runId: id, conns: [], note: (l) => { notes.push(l); void setRun(id, { note: notes.slice(-3).join(" · ") }); },
      waiting: (app, until) => { void setRun(id, { wait_app: app, wait_until: until }); } };
    try {
      const ai = claudeHealth();
      if (ai.checked && !ai.ok) throw new AIUnavailable(ai.issue ?? `${ai.name} can't answer right now.`);
      ctx.conns = await connections(userId).catch(() => []);
      await fillAll(ctx, huntId, id, flag, { colIds, retry });
      await setRun(id, { phase: "done", status: flag.stop ? "stopped" : "done", finished_at: new Date(), wait_until: null, wait_app: null });
    } catch (err) {
      await setRun(id, { status: "failed", error: (err as Error).message.slice(0, 400), finished_at: new Date() });
    } finally {
      running.delete(id);
    }
  })();
  return { runId: id, queued: false };
}

const clamp = (n: unknown) => (typeof n === "number" ? Math.max(0, Math.min(100, Math.round(n))) : null);

// ---------- people, emails, checks ----------

export async function findPeopleFor(userId: string, huntId: string, companyIds: string[] | null): Promise<string> {
  const id = newId("run");
  await q("insert into runs (id, hunt_id, user_id, status, phase) values ($1,$2,$3,'running','people')", [id, huntId, userId]);
  const flag = { stop: false };
  running.set(id, flag);
  void (async () => {
    const notes: string[] = [];
    const ctx: Ctx = { userId, runId: id, conns: await connections(userId), note: (l) => { notes.push(l); void setRun(id, { note: notes.slice(-3).join(" · ") }); },
      waiting: (app, until) => { void setRun(id, { wait_app: app, wait_until: until }); } };
    try {
      const h = (await one<HuntRow>("select * from hunts where id = $1", [huntId]))!;
      const rows = (await q<{ id: string; domain: string }>(
        companyIds?.length ? "select id, domain from companies where hunt_id = $1 and id = any($2)" : "select id, domain from companies where hunt_id = $1 and status = 'passed' and people_status = 'none' order by fit desc nulls last",
        companyIds?.length ? [huntId, companyIds] : [huntId])).rows;
      if (!appsFor(ctx, "people").length) throw new Error("Connect an app that finds people, such as Apollo or Hunter, in One.");
      await pool(rows, 3, async (c) => {
        await q("update companies set people_status = 'finding' where id = $1", [c.id]);
        const { people } = await findPeople(ctx, c.domain, h.titles, 2);
        for (const p of people) {
          const check = p.emailVerified ? "verified" : "unchecked";
          await q(`insert into people (id, company_id, hunt_id, user_id, first_name, last_name, title, seniority, department, linkedin, email, email_source, email_confidence, check_status, check_source)
                   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) on conflict (company_id, email) do nothing`,
            [newId("per"), c.id, huntId, userId, p.firstName, p.lastName, p.title, p.seniority, p.department, p.linkedin, p.email, p.source, p.emailConfidence, check, p.emailVerified ? p.source : null]);
          await bump(id, "people");
          if (p.email) await bump(id, "emails");
        }
        await q("update companies set people_status = $2 where id = $1", [c.id, people.length ? "found" : "none_found"]);
      }, () => flag.stop);

      // checks: every email once, verified ones get a second opinion when credits allow
      await setRun(id, { phase: "check" });
      const toCheck = (await q<{ id: string; email: string; check_status: string; email_source: string }>(
        "select id, email, check_status, email_source from people where hunt_id = $1 and email is not null and check_status in ('unchecked','verified') order by (check_status = 'unchecked') desc, created_at", [huntId])).rows;
      for (const p of toCheck) {
        if (flag.stop || !appsFor(ctx, "check").filter((c) => c.platform !== p.email_source).length) break;
        await q("update people set check_status = 'checking' where id = $1", [p.id]);
        const r = await checkEmail(ctx, p.email, p.email_source);
        const before = p.check_status;
        if (!r || r.source === p.email_source) { await q("update people set check_status = $2 where id = $1", [p.id, before]); continue; }
        const st = r.check.status === "valid" ? (before === "verified" ? "verified_twice" : "verified") : r.check.status === "invalid" ? "invalid" : r.check.status === "catch_all" ? "may_bounce" : before === "verified" ? "verified" : "unknown";
        await q("update people set check_status = $2, check_source = coalesce(check_source || ' + ', '') || $3, check_detail = $4 where id = $1", [p.id, st, r.source, r.check.detail]);
        await bump(id, "checked");
      }
      await setRun(id, { phase: "done", status: flag.stop ? "stopped" : "done", finished_at: new Date() });
    } catch (err) {
      await setRun(id, { status: "failed", error: (err as Error).message.slice(0, 400), finished_at: new Date() });
    } finally {
      running.delete(id);
    }
  })();
  return id;
}
