// Scout's edge. Hosted Scout runs on each person's own computer; this Worker is the only
// piece the One team hosts. It holds the Scout Connect app's two secrets and does three jobs:
//
//   GET  /authorize   start Sign in with One (PKCE + state in a short signed cookie)
//   GET  /callback    swap the code for the person's permanent cu_ id, hand their computer
//                     a session signed by this Worker, and send them back to localhost
//   POST /call        check the session, add the Connect key + cu_ id, pass the call to One
//   GET  /connections the apps the person granted, every page
//   GET  /me          who signed in (name, email)
//   POST /renew       a fresh session for a valid one (sessions last 30 days from their last renewal)
//
// It keeps nothing: no database, no KV, no logs of bodies. The session is the only state,
// and it lives on the person's computer. Turning Scout off in One ends every call at once.

export interface Env {
  ONE_CLIENT_ID: string;
  ONE_CLIENT_SECRET: string;
  ONE_CONNECT_KEY: string;
  SESSION_SECRET: string;
  ONE_PERMISSION_SET?: string;
  ONE_API?: string;
}

const SCOPES = ["user:profile:read", "user:connections:read", "user:connections:write", "org:connections:read", "org:connections:write", "project:connections:read", "project:connections:write"];
const TX_COOKIE = "scout_tx";
/** A session works for 30 days after it was last renewed; /renew hands back a fresh one while it is still valid. */
const SESSION_TTL_MS = 30 * 86400_000;
const enc = new TextEncoder();

const b64url = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const random = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
async function seal(secret: string, value: unknown): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(value)));
  return `${body}.${await hmac(secret, body)}`;
}
async function open<T>(secret: string, token: string | null | undefined): Promise<T | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const want = await hmac(secret, body);
  if (want.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff) return null;
  try { return JSON.parse(new TextDecoder().decode(fromB64url(body))) as T; } catch { return null; }
}

/** Only this person's own computer may receive their session. */
function localBack(raw: string | null): URL | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1") ? u : null;
  } catch { return null; }
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const cookieOf = (req: Request, name: string) => req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? null;

interface Tx { state: string; verifier: string; back: string; nonce: string; exp: number }
interface Session { cu: string; org?: string; project?: string; iat: number; v: 1 }

async function session(req: Request, env: Env): Promise<Session | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const s = await open<Session>(env.SESSION_SECRET, token);
  return s && /^cu_[0-9a-f]{64}$/.test(s.cu) && typeof s.iat === "number" && Date.now() - s.iat < SESSION_TTL_MS ? s : null;
}

function oneHeaders(env: Env, s: Session): Record<string, string> {
  return {
    "X-One-Secret": env.ONE_CONNECT_KEY,
    "X-One-Connect-User-Id": s.cu,
    ...(s.org ? { "X-One-Organization-Id": s.org } : {}),
    ...(s.project ? { "X-One-Project-Id": s.project } : {}),
  };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const api = (env.ONE_API ?? "https://api.withone.ai").replace(/\/+$/, "");
    const redirectUri = `${url.origin}/callback`;

    if (url.pathname === "/" || url.pathname === "/health") return json({ ok: true, app: "scout-edge" });

    if (url.pathname === "/authorize" && req.method === "GET") {
      const back = localBack(url.searchParams.get("back"));
      if (!back) return json({ error: { message: "back must be a localhost address" } }, 400);
      const tx: Tx = { state: random(), verifier: random(48), back: back.toString(), nonce: (url.searchParams.get("nonce") ?? "").slice(0, 80), exp: Date.now() + 15 * 60_000 };
      const challenge = b64url(await crypto.subtle.digest("SHA-256", enc.encode(tx.verifier)));
      const to = new URL(`${api}/oauth/authorize`);
      to.searchParams.set("client_id", env.ONE_CLIENT_ID);
      to.searchParams.set("redirect_uri", redirectUri);
      to.searchParams.set("response_type", "code");
      to.searchParams.set("scope", SCOPES.join(" "));
      to.searchParams.set("state", tx.state);
      to.searchParams.set("code_challenge", challenge);
      to.searchParams.set("code_challenge_method", "S256");
      if (env.ONE_PERMISSION_SET) to.searchParams.set("permission_set", env.ONE_PERMISSION_SET);
      const hint = url.searchParams.get("login_hint");
      if (hint) to.searchParams.set("login_hint", hint);
      return new Response(null, { status: 302, headers: { location: to.toString(), "set-cookie": `${TX_COOKIE}=${await seal(env.SESSION_SECRET, tx)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=900`, "cache-control": "no-store" } });
    }

    if (url.pathname === "/callback" && req.method === "GET") {
      const tx = await open<Tx>(env.SESSION_SECRET, cookieOf(req, TX_COOKIE));
      const clear = `${TX_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
      if (!tx || tx.exp < Date.now()) return new Response("This sign-in expired. Go back to Scout and press Continue with One again.", { status: 400, headers: { "set-cookie": clear } });
      const back = new URL(tx.back);
      back.searchParams.set("nonce", tx.nonce);
      const bounce = (params: Record<string, string>) => {
        for (const [k, v] of Object.entries(params)) back.searchParams.set(k, v);
        return new Response(null, { status: 302, headers: { location: back.toString(), "set-cookie": clear, "cache-control": "no-store" } });
      };
      if (url.searchParams.get("state") !== tx.state) return bounce({ error: "state" });
      const err = url.searchParams.get("error");
      if (err) return bounce({ error: err === "access_denied" ? "denied" : "failed" });
      const code = url.searchParams.get("code");
      if (!code) return bounce({ error: "failed" });
      const res = await fetch(`${api}/oauth/token`, {
        method: "POST",
        headers: { authorization: `Basic ${btoa(`${env.ONE_CLIENT_ID}:${env.ONE_CLIENT_SECRET}`)}`, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: tx.verifier }),
      });
      if (!res.ok) return bounce({ error: "exchange" });
      const t = (await res.json()) as { connect_user_id?: string; access_token?: string };
      if (!t.connect_user_id || !/^cu_[0-9a-f]{64}$/.test(t.connect_user_id)) return bounce({ error: "no_user" });
      let org: string | undefined, project: string | undefined;
      try {
        const claims = JSON.parse(new TextDecoder().decode(fromB64url(t.access_token!.split(".")[1]!))) as { organization_ids?: string[]; project_ids?: string[] };
        org = claims.organization_ids?.[0]; project = claims.project_ids?.[0];
      } catch { /* personal space */ }
      // The access token is not kept anywhere: key mode needs only the cu_ id.
      return bounce({ session: await seal(env.SESSION_SECRET, { cu: t.connect_user_id, org, project, iat: Date.now(), v: 1 } satisfies Session) });
    }

    // Everything below needs a session this Worker signed.
    const s = await session(req, env);
    if (!s) return json({ error: { message: "Sign in with One again." } }, 401);

    if (url.pathname === "/me" && req.method === "GET") {
      const r = await fetch(`${api}/v1/users/whoami`, { headers: oneHeaders(env, s) });
      return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }

    if (url.pathname === "/renew" && req.method === "POST") {
      return json({ session: await seal(env.SESSION_SECRET, { ...s, iat: Date.now() } satisfies Session) });
    }

    if (url.pathname === "/connections" && req.method === "GET") {
      const rows: unknown[] = [];
      for (let page = 1; page <= 20; page++) {
        const r = await fetch(`${api}/v1/connections/reachable?limit=100&page=${page}`, { headers: oneHeaders(env, s) });
        if (!r.ok) return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
        const j = (await r.json()) as { rows?: unknown[]; connections?: unknown[]; pages?: number; total?: number };
        const got = j.rows ?? j.connections ?? [];
        rows.push(...got);
        if (!got.length || (j.pages ? page >= j.pages : got.length < 100)) break;
      }
      return json({ connections: rows });
    }

    if (url.pathname === "/call" && req.method === "POST") {
      const b = (await req.json().catch(() => null)) as { connectionKey?: string; actionId?: string; method?: string; path?: string; query?: Record<string, string | string[]>; body?: unknown } | null;
      const method = (b?.method ?? "").toUpperCase();
      if (!b?.connectionKey || !b.actionId?.startsWith("conn_mod_def::") || !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method) || !b.path?.startsWith("/") || b.path.includes(".."))
        return json({ error: { message: "connectionKey, actionId, method and path are required" } }, 400);
      const search = new URLSearchParams();
      for (const [k, v] of Object.entries(b.query ?? {})) for (const item of Array.isArray(v) ? v : [v]) search.append(k, String(item));
      const takesBody = method !== "GET" && method !== "DELETE" && b.body !== undefined;
      const r = await fetch(`${api}/v1/passthrough${b.path}${search.size ? `?${search}` : ""}`, {
        method,
        headers: { ...oneHeaders(env, s), "x-one-connection-key": b.connectionKey, "x-one-action-id": b.actionId, ...(takesBody ? { "content-type": "application/json" } : {}) },
        body: takesBody ? JSON.stringify(b.body) : undefined,
      });
      // One's answer, unchanged: the person's own data goes straight back to their computer.
      const headers = new Headers({ "content-type": r.headers.get("content-type") ?? "application/json", "cache-control": "no-store" });
      for (const h of ["retry-after", "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset"]) { const v = r.headers.get(h); if (v) headers.set(h, v); }
      return new Response(r.body, { status: r.status, headers });
    }

    return json({ error: { message: "Not found" } }, 404);
  },
};
