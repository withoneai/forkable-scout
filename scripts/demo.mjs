// The check that a copy of Scout works, keyless: `pnpm start --check`, `pnpm scout demo`, and what
// `npm create forkable` runs (FORKABLE_CREATE=1). It starts Scout's server on its own throwaway
// folder and Postgres (never ~/.scout) and its own ports, so it can run next to your real Scout,
// loads the sample hunt, prints one line and exits 0. SCOUT_DEMO_HOME keeps one folder to reuse.
// Plain `pnpm start` opens Scout itself (scripts/start.mjs).
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const port = Number(process.env.SCOUT_DEMO_PORT ?? 52399);
const pgPort = Number(process.env.SCOUT_DEMO_PG_PORT ?? 55499);
const keep = process.env.SCOUT_DEMO_HOME;
const home = keep ? resolve(keep) : mkdtempSync(join(os.tmpdir(), "scout-demo-"));
if (home === resolve(os.homedir(), ".scout")) { console.error("The demo never uses ~/.scout. Pick another SCOUT_DEMO_HOME."); process.exit(2); }

const base = `http://localhost:${port}`;
const server = spawn(process.execPath, [resolve(root, "server/node_modules/tsx/dist/cli.mjs"), "src/index.ts"], {
  cwd: resolve(root, "server"), stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, SCOUT_DEMO: "1", SCOUT_HOME: home, SCOUT_PORT: String(port), SCOUT_PG_PORT: String(pgPort), SCOUT_UI_URL: base, SCOUT_CONNECT: "off" },
});
server.stdout.on("data", () => {}); // the server's own lines are about sign-in, which the demo has none of

let stopping = false;
const stop = () => { stopping = true; server.kill("SIGTERM"); };
let cleaned = false;
const clean = () => { if (cleaned) return; cleaned = true; if (!keep) rmSync(home, { recursive: true, force: true }); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
// Stopped by us: our own result (0, or 1 when the sample did not load). Died on its own: its code.
server.on("exit", (code) => { clean(); process.exit(stopping ? process.exitCode ?? 0 : code || 1); });

for (let i = 0; i < 120; i++) {
  try { const r = await fetch(`${base}/api/health`); if (r.ok) break; } catch { /* starting */ }
  await new Promise((r) => setTimeout(r, 500));
}

let ok = false;
try { const r = await fetch(`${base}/api/sample/open`, { method: "POST" }); ok = r.ok; } catch { /* reported below */ }
if (!ok) {
  console.error("The sample hunt did not load. The server's lines above say why.");
  process.exitCode = 1;
} else {
  const f = JSON.parse(readFileSync(resolve(root, "fixtures/sample-hunt.json"), "utf8"));
  console.log(`✓ Scout works: the sample hunt loaded (${f.companies.length} companies).`);
}
stop();
