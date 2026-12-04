// Builds the npm package in pkg/: the UI, the server as one file, and the launcher.
// Usage: SCOUT_EDGE_URL=https://scout-edge.<you>.workers.dev node scripts/pack.mjs
import { execSync } from "node:child_process";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const pkg = resolve(root, "pkg");
const edge = process.env.SCOUT_EDGE_URL;
if (!edge?.startsWith("https://")) throw new Error("Set SCOUT_EDGE_URL to the deployed edge, e.g. https://scout-edge.<you>.workers.dev");

rmSync(resolve(pkg, "dist"), { recursive: true, force: true });
execSync("pnpm --filter ./ui build", { cwd: root, stdio: "inherit" });
cpSync(resolve(root, "ui/dist"), resolve(pkg, "dist/ui"), { recursive: true });
execSync(
  "pnpm exec esbuild server/src/index.ts --bundle --platform=node --format=esm --target=node20 " +
    "--outfile=pkg/dist/server.js --external:embedded-postgres --external:pg --external:pg-native --log-level=warning " +
    `--banner:js="import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);"`,
  { cwd: root, stdio: "inherit" },
);
cpSync(resolve(root, "one.connect.ts"), resolve(pkg, "one.connect.ts"));
cpSync(resolve(root, "LICENSE"), resolve(pkg, "LICENSE"));
const bin = resolve(pkg, "bin/scout.js");
writeFileSync(bin, readFileSync(bin, "utf8").replace(/"__EDGE_URL__"|"https:\/\/scout-edge[^"]*"/, JSON.stringify(edge)));
console.log(`packed pkg/ for ${edge}`);
