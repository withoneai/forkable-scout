#!/usr/bin/env node
// npx @krishp/scout — Scout on your own computer.
// Starts Scout's server and its own Postgres (in ~/.scout), then opens it in your browser.
// You sign in with One; your leads stay in ~/.scout and nowhere else.
import { execFileSync, spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, "..");
const [major] = process.versions.node.split(".").map(Number);
if (major < 20) {
  console.error(`Scout needs Node 20 or newer. You have ${process.version}. Get it at https://nodejs.org`);
  process.exit(1);
}

const port = Number(process.env.SCOUT_PORT ?? 52390);
const url = `http://localhost:${port}`;
process.env.SCOUT_PORT = String(port);
process.env.SCOUT_TRANSPORT ??= "hosted";
process.env.SCOUT_EDGE_URL ??= "https://scout-edge.scout-edge.workers.dev";
process.env.SCOUT_ROOT ??= pkg;
process.env.SCOUT_UI_DIST ??= resolve(pkg, "dist/ui");
process.env.SCOUT_UI_URL ??= url;

const openBrowser = () => {
  if (process.env.SCOUT_NO_OPEN) return;
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try { spawn(cmd, args, { stdio: "ignore", detached: true }).unref(); } catch { /* print the link instead */ }
};
const healthy = async () => { try { return (await fetch(`${url}/api/health`)).ok; } catch { return false; } };

if (await healthy()) {
  console.log(`Scout is already running: ${url}`);
  openBrowser();
  process.exit(0);
}

const has = (bin) => { try { execFileSync(process.platform === "win32" ? "where" : "which", [bin], { stdio: "ignore" }); return true; } catch { return false; } };
const ai = ["claude", "codex", "gemini"].filter(has);

console.log("\n  Scout — find companies and the people to talk to, on your own accounts.\n");
if (!ai.length) console.log("  ! Scout needs an AI on this computer to read sites and judge fit. Install one and sign in:\n    Claude Code  npm install -g @anthropic-ai/claude-code   then run `claude`\n    Codex        npm install -g @openai/codex               then run `codex login`\n    Gemini CLI   npm install -g @google/gemini-cli          then run `gemini`\n");
else console.log(`  AI found: ${ai.map((a) => ({ claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI" })[a]).join(", ")} (pick one at the bottom left in Scout)\n`);

await import(resolve(pkg, "dist/server.js"));
for (let i = 0; i < 120 && !(await healthy()); i++) await new Promise((r) => setTimeout(r, 250));
console.log(`\n  Open ${url}  (Ctrl+C to stop)\n  Your data: ${process.env.SCOUT_HOME ?? "~/.scout"}\n`);
openBrowser();
