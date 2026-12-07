import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { PORT, TRANSPORT, UI_URL } from "./config.js";
import { creator, reloadConnect } from "./connect.js";
import { bootDb, q, stopDb } from "./db.js";
import { claudeHealth } from "./claude.js";

const log = (l: string) => console.log(l);
await bootDb(log);
// Jobs live in this process. Any still marked running were cut off when Scout last closed.
await q("update runs set status = 'stopped', error = 'Scout was closed while this ran.', finished_at = now() where status = 'running'");
await q("update companies set status = 'error', left_out_reason = 'Scout was closed while reading this one.' where status in ('reading','judging')");
await q("update companies set people_status = 'none' where people_status = 'finding'");
await reloadConnect(log);
claudeHealth(); // checks Claude Code in the background, so New hunt can say what is wrong before anyone types
serve({ fetch: app.fetch, port: PORT, hostname: "127.0.0.1" }, () => {
  log(`[scout] server on http://localhost:${PORT}${TRANSPORT === "cli" ? " (development: calls run through the One CLI)" : ""}`);
  log(`[scout] open ${UI_URL}`);
});
const shutdown = async () => { creator.stop(); await stopDb(); process.exit(0); };
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
