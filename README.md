# Scout

Find companies that fit, the people who own the problem, and emails you can trust.
Every call runs on **your own** accounts through One Connect (research apps read only; Gmail,
HubSpot and Attio only when you press Send or Push), and your own
Claude Code, Codex or Gemini CLI subscription does the reading, with every tool turned off.
Leads stay on your computer in `~/.scout`.

Two ways to run it:

- **Hosted (no setup):** `npx @krishp/scout`. Signs in through the One team's Scout Connect app,
  via Scout's edge (`edge/`). See [Hosted Scout](#hosted-scout).
- **Fork it:** run this repo with your own Connect app. See [Run it](#run-it).

## Run it

```bash
pnpm install
pnpm dev            # server on :52390, app on http://localhost:5690
```

Then open http://localhost:5690 and press **Open Scout**:

1. **Create my Connect app.** Runs `one connect create` on `one.connect.ts` (Exa, Firecrawl,
   Apollo, Hunter, ZeroBounce read only; Gmail, HubSpot, Attio read and write, all optional).
   Approve it in the browser; the CLI writes the
   app's ids to `.env`.
2. **Paste the client secret and the Connect key** shown once on that page. They go to your
   macOS Keychain, never to a file.
3. **Continue with One.** Connect your apps on One's page and you are in.

Needs: Node 22.12+, pnpm, the One CLI logged in (`npm i -g @withone/cli && one login`),
and one of Claude Code (`claude`), Codex (`codex login`) or Gemini CLI (`gemini`) signed in.

## How a run works

| Step | Uses the first connected app of | What it does |
|---|---|---|
| Find companies | Exa, Firecrawl | Searches by meaning; Exa adds HQ, size and funding |
| Read their sites | Firecrawl | Home page, the page the hunt cares about most, and the privacy page when the provider is still unnamed |
| Judge | your Claude Code, Codex or Gemini (no tools) | Checks each rule, the hunt's provider question and extra columns, each with an exact quote and the page URL |
| Find people and emails | Apollo, Hunter | Only when you press **Find people** |
| Check emails | ZeroBounce, Hunter | Every email the source did not already verify |

If an app refuses for a lasting reason (no API on your plan, out of credits, outside your
grant), Scout sets it aside for the run and uses the next one. Every call is on the
**Logs** screen.

## Your own columns

Press **+** at the end of the table header. A column is a name and one question
("Free plan" · "Can people use it for free, or start a free trial?"). Scout fills it for every
company that passed or is unclear, from the cheapest place that has the answer:

1. **Already known** (team size, founded, last round): shown at once, free.
2. **Pages Scout already read**: your AI answers from them, no web calls.
3. **One more page** where those don't say: Scout finds the right page on their site
   (pricing, careers...) and reads it, at most two Firecrawl calls.

Every later run asks every column in the call each new company already gets, so new companies
arrive filled. Click a header to edit its question, sort, filter, move, fill empty cells, hide
(keeps the values) or delete. **Fields** lists every column. Up to 10 columns your AI fills per hunt.

## Ask (the chat)

**Ask** (⌘J) opens a panel that answers questions about the hunt with your own AI, tool-less like
every other call. It reads the companies on your screen and can ask Scout for their saved pages
or the other tabs. Every company it mentions links to that company. It never changes anything:
to add a column, show some companies, sort, find people, keep or skip, or run again, it shows a
card and your **Approve** is what acts. Chats are saved per hunt in your database.

## Agents and the CLI

Scout answers AI apps at `http://localhost:52390/mcp` (MCP over HTTP, JSON answers) and through
`scout mcp`, a stdio bridge. **Agents and CLI** in Scout connects Claude Code, Codex, Cursor or
Claude Desktop with one click; `scout login` signs the terminal in (PKCE through your signed-in
browser). Tokens are stored hashed; each app's own token lives in `~/.scout/agents/<app>.json`
(mode 0600), never in the app's config. Tools: `list_hunts`, `get_hunt`, `search_companies`,
`get_company`, `search_people`, `ask`, `run_hunt`. Everything is read only except `run_hunt`.
The CLI (`pkg/bin/scout.js`) mirrors them: `scout hunts | hunt | companies | company | people | ask | run`.

## Where things live

- `one.connect.ts`: what the Connect app asks for. Change the list (or use `ask: "everything"`) and run setup again.
- `server/src/engine/apps.ts`: one adapter per app, grouped by job. Adding an app is one adapter.
- `server/src/engine/prompts.ts`: the prompts your AI answers (draft a hunt, judge a company).
- `server/src/engine/columns.ts`: your columns and how each cell gets filled.
- `server/src/chat.ts`: the chat panel's turn: what your AI sees and the cards it may propose.
- `server/src/claude.ts`: the three AI engines and how each runs with its tools turned off.
- `server/src/mcp.ts`: the MCP tools, CLI tokens and the one-click agent installs.
- `~/.scout/db`: your Postgres, started on demand, with its own password in `~/.scout/pg.json`. `SCOUT_DATABASE_URL` points Scout at another one.

`SCOUT_TRANSPORT=cli pnpm dev:server` runs every call through your logged-in One CLI instead
of a Connect grant. It is for developing Scout before a Connect app exists.

## Hosted Scout

```
npx @krishp/scout  →  Scout + its own Postgres on your computer (~/.scout), opens localhost:52390
   Continue with One  →  edge /authorize  →  One's consent page (the Scout Connect app)
   edge /callback     →  swaps the code for your permanent cu_ id, signs a session for your computer
   every call         →  edge /call adds the Connect key + your cu_ id and passes it to One
```

- `edge/`: a Cloudflare Worker. It holds the Scout Connect app's client secret and Connect key
  as Worker secrets and stores nothing (no database, no request or response logs).
- `pkg/`: the npm package (prebuilt UI + one-file server + launcher). Build with
  `SCOUT_EDGE_URL=https://<your edge>.workers.dev node scripts/pack.mjs`, then `npm publish` from `pkg/`.
- `site/`: the public landing page (static files only). `pnpm deploy:site`.

Deploying your own edge:

```bash
cd edge
export CLOUDFLARE_ACCOUNT_ID=<your account>
npx wrangler deploy
echo '{"ONE_CLIENT_ID":"…","ONE_CLIENT_SECRET":"…","ONE_CONNECT_KEY":"…","ONE_PERMISSION_SET":"…","SESSION_SECRET":"<32+ random bytes>"}' | npx wrangler secret bulk
```

Add `https://<your edge>/callback` to `redirectUris` in `one.connect.ts` and run `one connect create`.
Never commit these values: secrets live only in Cloudflare (edge) and your Keychain (forks).
