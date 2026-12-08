import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { PORT, TRANSPORT, UI_URL } from "./config.js";
import { creator, reloadConnect } from "./connect.js";
import { bootDb, q, stopDb } from "./db.js";
import { claudeHealth } from "./claude.js";
import { edge } from "./one.js";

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
/**
 * Hosted mode: keep each person's edge session fresh. The edge accepts a session for 30 days
 * after it was signed or last renewed; Scout renews once it is a week old, while it is running.
 */
async function renewSessions() {
  if (TRANSPORT !== "hosted") return;
  const rows = (await q<{ user_id: string }>("select user_id from connect_users where reference like 'hosted:%' and updated_at < now() - interval '7 days'")).rows;
  for (const u of rows) {
    try {
      const r = await edge(u.user_id, "/renew", { method: "POST" });
      if (!r.ok) continue; // an older edge without /renew, or a session already past 30 days: sign in again
      const j = (await r.json()) as { session?: string };
      if (j.session) await q("update connect_users set reference = $2, updated_at = now() where user_id = $1", [u.user_id, `hosted:${j.session}`]);
    } catch { /* next time */ }
  }
}
const renew = () => { renewSessions().catch((e) => console.error("[scout] session renewal:", (e as Error).message)); };
const renewTimer = setInterval(renew, 60 * 60_000);
setTimeout(renew, 15_000);

const shutdown = async () => { clearInterval(renewTimer); creator.stop(); await stopDb(); process.exit(0); };
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
