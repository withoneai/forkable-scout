// Where Scout keeps things and how it finds its Connect app.
//
// Ports are pinned so the Connect redirect URI never floats:
//   server  http://localhost:52390   (API, Sign in with One callback)
//   ui      http://localhost:5690    (Vite, proxies /api to the server)
//   mcp     http://localhost:52390/mcp  (for AI apps; the CLI and `scout mcp` use it too)
//
// The Connect app's public ids come from .env (written by `one connect create`);
// the two secrets come from the macOS Keychain (pasted on /setup/connect), or
// from .env when someone prefers that.

import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = process.env.SCOUT_ROOT ?? resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const HOME = process.env.SCOUT_HOME ?? resolve(os.homedir(), ".scout");
export const PORT = Number(process.env.SCOUT_PORT ?? 52390);
export const UI_URL = process.env.SCOUT_UI_URL ?? "http://localhost:5690";
export const PG_PORT = Number(process.env.SCOUT_PG_PORT ?? 55490);
export const VERSION = "0.6.0";
export const localRedirectUri = () => `http://localhost:${PORT}/api/one/callback`;

/**
 * How Scout reaches One.
 *  connect (default): every call goes through the person's own Connect grant (Connect key + their cu_ id).
 *  cli: development and tests only. Calls run through the One CLI that is logged in on this computer,
 *       so the engine can be exercised before a Connect app exists. Never the default.
 */
export const TRANSPORT: "connect" | "cli" | "hosted" = process.env.SCOUT_TRANSPORT === "cli" ? "cli" : process.env.SCOUT_TRANSPORT === "hosted" ? "hosted" : "connect";
/** hosted: the One team's Scout Connect app, reached through Scout's edge (edge/). No setup, no keys on this computer. */
export const EDGE_URL = (process.env.SCOUT_EDGE_URL ?? "https://scout-edge.workers.dev").replace(/\/+$/, "");

export const CONNECT_ENV_NAMES = ["ONE_CLIENT_ID", "ONE_CLIENT_SECRET", "ONE_CONNECT_KEY", "ONE_PERMISSION_SET", "ONE_REDIRECT_URI"] as const;
export type ConnectEnvName = (typeof CONNECT_ENV_NAMES)[number];

/** .env at the repo root, read fresh each time (the CLI rewrites it after approval). */
export function readDotEnv(): Record<string, string> {
  const file = resolve(ROOT, ".env");
  const out: Record<string, string> = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2]!;
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (v) out[m[1]!] = v;
  }
  return out;
}

/** Process env wins over .env, so CI and shells can override. */
export function connectEnv(): Partial<Record<ConnectEnvName, string>> {
  const file = readDotEnv();
  const out: Partial<Record<ConnectEnvName, string>> = {};
  for (const n of CONNECT_ENV_NAMES) {
    const v = process.env[n] ?? file[n];
    if (v) out[n] = v;
  }
  return out;
}
