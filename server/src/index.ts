import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { PORT, TRANSPORT, UI_URL } from "./config.js";
import { creator, reloadConnect } from "./connect.js";
import { bootDb, stopDb } from "./db.js";
import { claudeHealth } from "./claude.js";

const log = (l: string) => console.log(l);
await bootDb(log);
await reloadConnect(log);
claudeHealth(); // checks Claude Code in the background, so New hunt can say what is wrong before anyone types
serve({ fetch: app.fetch, port: PORT, hostname: "127.0.0.1" }, () => {
  log(`[scout] server on http://localhost:${PORT}${TRANSPORT === "cli" ? " (development: calls run through the One CLI)" : ""}`);
  log(`[scout] open ${UI_URL}`);
});
const shutdown = async () => { creator.stop(); await stopDb(); process.exit(0); };
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
