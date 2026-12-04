// Sign in with One, the forkable way:
//   1. "Create my Connect app" runs `one connect create` (connect-create.ts). It writes the
//      app's ids to .env after you approve it in the browser.
//   2. You paste the client secret and the Connect key, shown once on that page. They go to
//      the macOS Keychain (connect-store.ts), never to a file Scout commits.
//   3. "Continue with One" runs the two Connect routes below. The callback stores your
//      permanent cu_ id; every call after that is Connect key + cu_ id (one.ts).

import { createOneConnect, parseUserReference, type OneConnectKeyClient } from "@withone/connect/server";
import { HOME, ROOT, connectEnv, localRedirectUri, type ConnectEnvName } from "./config.js";
import { ConnectStore, type ConnectName } from "./connect-store.js";
import { ConnectCreator } from "./connect-create.js";
import { one, q } from "./db.js";
import { setOneConnect } from "./one.js";

export const store = new ConnectStore(HOME);
export let resolved: Partial<Record<ConnectEnvName, string>> = {};

export async function reloadConnect(log: (l: string) => void = () => {}): Promise<OneConnectKeyClient | null> {
  const stored = await store.values();
  const env = connectEnv();
  resolved = { ...stored, ...env };
  if (!resolved.ONE_REDIRECT_URI) resolved.ONE_REDIRECT_URI = localRedirectUri();
  if (!isConfigured()) { setOneConnect(null); return null; }
  const client = createOneConnect({
    clientId: resolved.ONE_CLIENT_ID!,
    clientSecret: resolved.ONE_CLIENT_SECRET!,
    redirectUri: resolved.ONE_REDIRECT_URI!,
    permissionSet: resolved.ONE_PERMISSION_SET,
    connectKey: resolved.ONE_CONNECT_KEY!,
    returnTo: "/app",
    userStore: {
      async saveUser(userId, reference) {
        const cu = parseUserReference(reference)?.connectUserId ?? null;
        await q(`insert into connect_users (user_id, reference, connect_user_id, updated_at) values ($1,$2,$3,now())
                 on conflict (user_id) do update set reference = excluded.reference, connect_user_id = excluded.connect_user_id, updated_at = now()`, [userId, reference, cu]);
      },
      async loadUser(userId) {
        return (await one<{ reference: string }>("select reference from connect_users where user_id = $1", [userId]))?.reference ?? null;
      },
      async clearUser(userId) {
        await q("delete from connect_users where user_id = $1", [userId]);
      },
    },
  }) as OneConnectKeyClient;
  setOneConnect(client);
  log("[scout] Sign in with One is on");
  return client;
}

export const isConfigured = () => !!(resolved.ONE_CLIENT_ID && resolved.ONE_CLIENT_SECRET && resolved.ONE_CONNECT_KEY);
export const missing = (): ConnectName[] => (["ONE_CLIENT_ID", "ONE_CLIENT_SECRET", "ONE_CONNECT_KEY"] as ConnectName[]).filter((n) => !resolved[n]);

export const creator = new ConnectCreator({ root: ROOT, onApproved: async () => { await reloadConnect(); } });

/** Who signed in: /users/whoami for the name and email, /users/me for the picture. */
export async function profileOf(client: OneConnectKeyClient, userId: string) {
  const read = async (path: string) => {
    const r = await client.fetch(userId, path);
    return r.ok ? ((await r.json()) as Record<string, any>) : null;
  };
  const [who, me] = await Promise.all([read("/users/whoami").catch(() => null), read("/users/me").catch(() => null)]);
  const u = who?.user ?? {};
  const name = u.name || [me?.firstName, me?.lastName].filter(Boolean).join(" ") || null;
  const avatar = typeof me?.avatar === "string" && me.avatar.startsWith("https://") && !/picsum/.test(me.avatar) ? me.avatar : null;
  return { oneUserId: u.id ?? me?.id ?? null, name, email: (u.email ?? me?.email ?? null)?.toLowerCase() ?? null, avatar };
}
