// pnpm start: Scout's sample hunt in the terminal, keyless. No sign-in, no One calls, no browser.
// It starts Scout on its own throwaway folder and Postgres (never ~/.scout) and its own ports, so it
// can run next to your real Scout, loads the sample hunt, prints a short summary and exits 0.
// SCOUT_DEMO_HOME keeps one folder to reuse. `npm create forkable` runs the same thing with
// FORKABLE_CREATE=1 (`pnpm start --check` too), so a fresh fork proves itself.
// The app in the browser is always `pnpm dev`: Continue with One, or See a sample hunt first.
import { execSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const port = Number(process.env.SCOUT_DEMO_PORT ?? 52399);
const pgPort = Number(process.env.SCOUT_DEMO_PG_PORT ?? 55499);
const keep = process.env.SCOUT_DEMO_HOME;
const home = keep ? resolve(keep) : mkdtempSync(join(os.tmpdir(), "scout-demo-"));
if (home === resolve(os.homedir(), ".scout")) { console.error("The demo never uses ~/.scout. Pick another SCOUT_DEMO_HOME."); process.exit(2); }

// The UI, built when it is missing or older than its source (the server serves it next to the API).
const newest = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((m, d) => Math.max(m, d.isDirectory() ? newest(join(dir, d.name)) : statSync(join(dir, d.name)).mtimeMs), 0);
const dist = resolve(root, "ui/dist/index.html");
if (!existsSync(dist) || statSync(dist).mtimeMs < newest(resolve(root, "ui/src"))) {
  console.log("Building the app once…");
  execSync("pnpm --filter @scout/ui build", { cwd: root, stdio: "inherit" });
}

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
  const by = (st) => f.companies.filter((c) => c.status === st).length;
  const top = f.companies.filter((c) => c.status === "passed").sort((a, b) => (b.fit ?? 0) - (a.fit ?? 0)).slice(0, 5);
  const out = [`\nScout sample hunt: ${f.hunt.name}, researched ${f.researched}`, `${by("passed")} passed · ${by("unclear")} unclear · ${by("left_out")} left out, each rule with a quote from the company's own site\n`];
  for (const c of top) {
    const q = (c.rules ?? []).find((r) => r.verdict === "pass" && r.quote);
    out.push(`  ${String(c.fit ?? "").padStart(3)}  ${c.name}  ${c.sells ?? ""}`);
    if (q) out.push(`       "${q.quote}"  ${q.url}`);
  }
  out.push("\nOpen Scout: pnpm dev, then http://localhost:5690. Continue with One, or see this sample in the app.\n");
  console.log(out.join("\n"));
}
stop();
