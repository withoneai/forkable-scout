// Every call Scout makes to an app goes through here.
//
// connect (default): One Connect key mode. The server sends the app's Connect key and the
//   person's cu_ id to One's passthrough API; One adds that person's own Exa or Apollo key,
//   checks the grant (read only) and returns the app's answer unchanged. No MCP, no CLI.
// cli (development only, SCOUT_TRANSPORT=cli): the same actions run through the One CLI
//   logged in on this computer, so the engine can be tested before a Connect app exists.

import { spawn } from "node:child_process";
import os from "node:os";
import type { OneConnectKeyClient } from "@withone/connect/server";
import { EDGE_URL, TRANSPORT } from "./config.js";
import { one as dbOne } from "./db.js";
import { q } from "./db.js";

export interface Connection { platform: string; key: string; title: string; access: string; account: string | null }
export interface CallInput {
  platform: string; actionId: string; label: string; body?: unknown; query?: Record<string, string | string[]>;
  /** For actions outside ROUTES: the catalog's method and path, with `{{placeholders}}` filled from pathParams. */
  method?: string; path?: string; pathParams?: Record<string, string | number>;
}
/** A catalog path with its `{{placeholders}}` filled in, each value URL-encoded. */
export const fillPath = (path: string, params: Record<string, string | number> = {}) =>
  path.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => { if (params[k] == null) throw new Error(`Missing ${k} for ${path}`); return encodeURIComponent(String(params[k])); });
export interface CallResult { ok: boolean; status: number; data: unknown; error: string | null; blocked: boolean }

let oneConnect: OneConnectKeyClient | null = null;
export const setOneConnect = (c: OneConnectKeyClient | null) => { oneConnect = c; };
export const getOneConnect = () => oneConnect;

/** Apps the person granted, newest list each time (consent can change any minute). */
/** Method and path of each action Scout calls (One's catalog), so the edge can pass it straight through. */
const ROUTES: Record<string, [string, string]> = {
  "conn_mod_def::GLnP1aajcpM::B9YzjETpQGWIsmbugYJXJQ": ["POST", "/search"],
  "conn_mod_def::GJ2dOGF2UaM::fHokZ8K7RmCeCvjmrX7ApA": ["POST", "/v2/map"],
  "conn_mod_def::GJ2dOxYafzY::oV-TiF9nTQWwk8sfh0z0Nw": ["POST", "/v2/scrape"],
  "conn_mod_def::GJ2dPF9ibb0::W3SEmo9KREuvE1qqrbDSpg": ["POST", "/v2/search"],
  "conn_mod_def::GJz2AmtsIH8::-KnLbk4nSHurCgEJXsodwA": ["POST", "/api/v1/mixed_people/api_search"],
  "conn_mod_def::GJz1-5Pqiyg::USYoxmHNRM2-z8l50tKI_w": ["POST", "/api/v1/people/match"],
  "conn_mod_def::GKHsq6FmWMA::C-7oeOcBR4OdY0XWCKWglQ": ["GET", "/domain-search"],
  "conn_mod_def::GKHsrEOOBQg::cV6dy4XITlSBL97UlSc3QQ": ["GET", "/email-verifier"],
  "conn_mod_def::GMzU1XEB08A::LcXqwoxDRcqvJBN07O5LNg": ["GET", "/v2/validate"],
};

/** The session Scout's edge signed for this person (hosted mode). */
export async function hostedSession(userId: string): Promise<string | null> {
  const r = await dbOne<{ reference: string }>("select reference from connect_users where user_id = $1", [userId]);
  return r?.reference.startsWith("hosted:") ? r.reference.slice(7) : null;
}
export async function edge(userId: string, path: string, init: RequestInit = {}): Promise<Response> {
  const token = await hostedSession(userId);
  if (!token) return new Response(JSON.stringify({ error: { message: "Sign in with One first." } }), { status: 401 });
  return fetch(`${EDGE_URL}${path}`, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${token}` } });
}

export async function connections(userId: string): Promise<Connection[]> {
  if (TRANSPORT === "hosted") {
    const r = await edge(userId, "/connections");
    if (!r.ok) throw new Error(`One answered ${r.status} for your connections`);
    const j = (await r.json()) as { connections: { platform: string; key: string; name?: string; access?: unknown }[] };
    return j.connections.map((c) => ({ platform: c.platform, key: c.key, title: titleOf(c.platform), access: accessLabel(c.access), account: c.name ?? null }));
  }
  if (TRANSPORT === "cli") {
    const out = await runCli(["--agent", "connection", "list"]);
    const j = JSON.parse(out) as { connections?: { platform: string; key: string; name?: string; access?: unknown }[] };
    return (j.connections ?? []).map((c) => ({ platform: c.platform, key: c.key, title: titleOf(c.platform), access: accessLabel(c.access), account: c.name ?? null }));
  }
  if (!oneConnect) return [];
  const list = await oneConnect.listConnections(userId);
  return list.map((c) => ({ platform: c.platform, key: c.key, title: titleOf(c.platform), access: accessLabel(c.access), account: c.name ?? null }));
}

/** One's access policy for a connection, in words. */
export function accessLabel(a: unknown): string {
  const x = (a ?? {}) as { policy?: string; level?: string; methods?: string[]; access?: string[]; actions?: unknown[] };
  if (x.level === "read-only") return "Read only";
  if (x.level === "read-write") return "Read and write";
  if (x.policy === "full" || x.level === "full") return "Full access";
  if (x.policy === "methods") {
    const lv = x.access ?? (x.methods ?? []).map((m) => (m === "GET" ? "read" : m === "DELETE" ? "delete" : "write"));
    if (lv.every((l) => l === "read")) return "Read only";
    return lv.includes("delete") ? "Full access" : "Read and write";
  }
  if (x.policy === "actions") return `${x.actions?.length ?? 0} chosen actions`;
  return "Read only";
}

const TITLES: Record<string, string> = { exa: "Exa", firecrawl: "Firecrawl", apollo: "Apollo", hunter: "Hunter", "zero-bounce": "ZeroBounce", "never-bounce": "NeverBounce", hubspot: "HubSpot", "google-sheets": "Google Sheets", attio: "Attio" };
export const titleOf = (p: string) => TITLES[p] ?? p.split("-").map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");

/** One action, logged to the calls table (the Activity screen). */
export async function call(userId: string, runId: string | null, conn: Connection, input: CallInput): Promise<CallResult> {
  const t0 = Date.now();
  let res: CallResult;
  try {
    res = TRANSPORT === "cli" ? await callCli(conn, input) : TRANSPORT === "hosted" ? await callHosted(userId, conn, input) : await callConnect(userId, conn, input);
  } catch (err) {
    res = { ok: false, status: 0, data: null, error: err instanceof Error ? err.message : String(err), blocked: false };
  }
  const ms = Date.now() - t0;
  await q("insert into calls (user_id, run_id, platform, action, status, ok, ms, note, connection_key) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
    userId, runId, conn.platform, input.label, res.status, res.ok, ms, res.error ? res.error.slice(0, 2000) : null, conn.key,
  ]).catch(() => {});
  return res;
}

async function callConnect(userId: string, conn: Connection, input: CallInput): Promise<CallResult> {
  if (!oneConnect) return { ok: false, status: 0, data: null, error: "Sign in with One is not set up.", blocked: false };
  const r = await oneConnect.runAction(userId, { connectionKey: conn.key, actionId: input.actionId, body: input.body, query: input.query,
    ...(input.method ? { method: input.method } : {}), ...(input.path ? { path: input.path, pathParams: input.pathParams } : {}) });
  const error = r.ok ? null : r.blockedByGrant ? "Outside what you allowed Scout to do." : providerError(r.data) ?? `${conn.platform} answered ${r.status}`;
  return { ok: r.ok, status: r.status, data: r.data, error, blocked: r.blockedByGrant };
}

async function callHosted(userId: string, conn: Connection, input: CallInput): Promise<CallResult> {
  const route: [string, string] | undefined = input.method && input.path ? [input.method, fillPath(input.path, input.pathParams)] : ROUTES[input.actionId];
  if (!route) return { ok: false, status: 0, data: null, error: `Scout does not know the route of ${input.actionId}`, blocked: false };
  // A page that hangs (some sites keep Firecrawl busy for 5 minutes) is given up after 150 seconds,
  // so one slow site never holds a whole run.
  const r = await edge(userId, "/call", { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(150_000),
    body: JSON.stringify({ connectionKey: conn.key, actionId: input.actionId, method: route[0], path: route[1], query: input.query, body: input.body }) });
  const text = await r.text();
  let data: unknown = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* plain text */ }
  const blocked = r.status === 403 && /^\s*forbidden\s*$/i.test(text);
  const error = r.ok ? null : blocked ? "Outside what you allowed Scout to do." : providerError(data) ?? `${conn.platform} answered ${r.status}`;
  const ra = r.headers.get("retry-after");
  return { ok: r.ok, status: r.status, data, error: error && ra ? `${error} (retry after ${ra}s)` : error, blocked };
}

async function callCli(conn: Connection, input: CallInput): Promise<CallResult> {
  const args = ["--agent", "actions", "execute", conn.platform, input.actionId, conn.key, "--skip-validation"];
  if (input.body !== undefined) args.push("-d", JSON.stringify(input.body));
  if (input.query) args.push("--query-params", JSON.stringify(input.query));
  if (input.pathParams) args.push("--path-vars", JSON.stringify(input.pathParams));
  const out = await runCli(args).catch((e: Error) => e.message);
  let j: { response?: unknown; error?: string } = {};
  try { j = JSON.parse(out); } catch { return { ok: false, status: 0, data: null, error: out.slice(0, 300), blocked: false }; }
  if (j.error !== undefined) {
    const msg = String(j.error);
    const inner = msg.replace(/^Error:\s*/, "");
    let data: unknown = inner;
    try { data = JSON.parse(inner); } catch { /* plain text */ }
    const status = /403|not permitted|ACCESS_DENIED/i.test(msg) ? 403 : /402|credits/i.test(msg) ? 402 : 400;
    return { ok: false, status, data, error: providerError(data) ?? msg.slice(0, 300), blocked: false };
  }
  return { ok: true, status: 200, data: j.response, error: null, blocked: false };
}

/** The provider's own words, when it said something. */
function providerError(data: unknown): string | null {
  if (!data) return null;
  if (typeof data === "string") return data.slice(0, 300);
  const d = data as Record<string, unknown>;
  const e = d.error ?? d.message ?? (d.errors as { details?: string }[] | undefined)?.[0]?.details;
  return typeof e === "string" ? e.slice(0, 300) : null;
}

function runCli(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const c = spawn("one", args, { cwd: process.env.SCOUT_CLI_CWD ?? os.homedir(), stdio: ["ignore", "pipe", "pipe"], env: process.env });
    let out = "";
    let err = "";
    c.stdout.on("data", (d: Buffer) => (out += d.toString()));
    c.stderr.on("data", (d: Buffer) => (err += d.toString()));
    c.on("error", reject);
    c.on("close", () => resolve(out.trim() || err.trim()));
  });
}
