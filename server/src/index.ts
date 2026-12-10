import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { PORT, TRANSPORT, UI_URL } from "./config.js";
import { creator, reloadConnect } from "./connect.js";
import { bootDb, pool, q, stopDb } from "./db.js";
import { backupIfDue } from "./backup.js";
import { claudeHealth } from "./claude.js";
import { edge } from "./one.js";
import { tidyOwners } from "./owners.js";
import { purgeTrash } from "./data.js";
import { checkAllReplies } from "./mail.js";
import { backfillLinkedin, pollPhones } from "./playbook.js";

const log = (l: string) => console.log(l);
await bootDb(log);
await tidyOwners(log);
await purgeTrash();
// Jobs live in this process. Any still marked running were cut off when Scout last closed.
await q("update runs set status = 'stopped', cut_off = true, error = 'Scout was closed while this ran.', finished_at = now() where status = 'running'");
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
/** A backup once a day while Scout runs (see backup.ts). */
const daily = () => { backupIfDue(pool).then((b) => b && log(`[scout] backup saved: ${b.name}`)).catch((e) => console.error("[scout] backup:", (e as Error).message)); };
const backupTimer = setInterval(daily, 60 * 60_000);
setTimeout(daily, 60_000);
/** Replies to the threads Scout started, every 5 minutes while it runs. */
const replies = () => { checkAllReplies().catch((e) => console.error("[scout] replies:", (e as Error).message)); };
const repliesTimer = setInterval(replies, 5 * 60_000);
// Phone numbers Apollo is still finding: ask again every 30 seconds (0 credits).
const phones = () => { pollPhones().catch((e) => console.error("[scout] phones:", (e as Error).message)); };
const phonesTimer = setInterval(phones, 30_000);
void backfillLinkedin().then((n) => { if (n) console.log(`[scout] found the LinkedIn page of ${n} companies in pages Scout had already read`); }).catch(() => {});
setTimeout(replies, 30_000);
const renew = () => { renewSessions().catch((e) => console.error("[scout] session renewal:", (e as Error).message)); };
const renewTimer = setInterval(renew, 60 * 60_000);
setTimeout(renew, 15_000);

const shutdown = async () => { clearInterval(renewTimer); clearInterval(backupTimer); clearInterval(repliesTimer); clearInterval(phonesTimer); creator.stop(); await stopDb(); process.exit(0); };
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
