#!/usr/bin/env node
// pnpm start: open Scout. It starts the server and the app (the same as pnpm dev, with their lines
// kept in a log instead of this terminal), then opens http://localhost:5690/start, where you Continue
// with One or open the sample hunt first. Ctrl+C stops it.
// FORKABLE_CREATE=1 (what `npm create forkable` runs) or --check: the one-line keyless check instead
// (scripts/demo.mjs), which exits.
import { spawn } from "node:child_process";
import { createWriteStream, readFileSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
if (process.env.FORKABLE_CREATE === "1" || process.argv.includes("--check")) {
  const c = spawn(process.execPath, [resolve(root, "scripts/demo.mjs")], { cwd: root, stdio: "inherit" });
  c.on("exit", (code) => process.exit(code ?? 1));
} else {
  const ui = process.env.SCOUT_UI_URL ?? "http://localhost:5690";
  const api = `http://127.0.0.1:${process.env.SCOUT_PORT ?? 52390}/api/health`;
  const up = async (url) => { try { return (await fetch(url)).ok; } catch { return false; } };
  const open = () => {
    if (process.env.SCOUT_NO_OPEN) return;
    const c = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
    const a = process.platform === "win32" ? ["/c", "start", "", `${ui}/start`] : [`${ui}/start`];
    try { spawn(c, a, { stdio: "ignore", detached: true }).unref(); } catch { /* the link is printed */ }
  };
  if (await up(api)) {
    console.log(`Scout is already running at ${ui}`);
    open();
    process.exit(0);
  }
  const log = join(os.tmpdir(), "scout-start.log");
  const out = createWriteStream(log);
  const dev = spawn("pnpm", ["dev"], { cwd: root, stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32" });
  dev.stdout.pipe(out);
  dev.stderr.pipe(out);
  let stopping = false;
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stopping = true; dev.kill("SIGTERM"); });
  dev.on("exit", (code) => {
    if (!stopping) {
      const tail = (() => { try { return readFileSync(log, "utf8").trim().split("\n").slice(-15).join("\n"); } catch { return ""; } })();
      console.error(`\nScout stopped.${tail ? ` Its last lines (all of them in ${log}):\n\n${tail}` : ""}`);
    }
    process.exit(stopping ? 0 : code || 1);
  });
  process.stdout.write("Starting Scout…");
  let ready = false;
  for (let i = 0; i < 240 && !ready; i++) {
    await new Promise((r) => setTimeout(r, 500));
    ready = (await up(api)) && (await up(ui));
  }
  if (!ready) {
    console.error(`\nScout did not start within 2 minutes. Its lines are in ${log}`);
    stopping = true;
    dev.kill("SIGTERM");
  } else {
    console.log(`\rScout is running at ${ui}`);
    console.log("Continue with One to run your own hunt, or open the sample first. Ctrl+C to stop.");
    open();
  }
}
