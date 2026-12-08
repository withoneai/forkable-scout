# Scout

Describe who you want to sell to. Scout finds the companies, reads their sites, checks each one against your rules with a quote, and finds the people to talk to, with work emails checked.

```bash
npx @krishp/scout
```

That's it. Scout opens in your browser. Press **Continue with One**, connect the apps Scout asks for (Exa, Firecrawl, Apollo, Hunter, ZeroBounce, all read only), and start a hunt.

- **Your data stays on your computer.** Scout runs its own Postgres in `~/.scout`. Nothing is stored anywhere else.
- **Your accounts.** Every call runs on the apps you connect, through One Connect.
- **Your AI.** Scout uses your own Claude Code, Codex or Gemini CLI to read sites and judge fit, with every tool turned off.
- **Your columns.** Press **+** on the table and ask one question ("Do they have a free plan?"). Scout fills it for every company, and every new one after.
- **Ask.** Press **⌘J** to chat about your leads. Answers link to each company; nothing changes until you approve.

Needs Node 20+ and one of Claude Code, Codex or Gemini CLI, signed in. Stop Scout with Ctrl+C. Change the port with `SCOUT_PORT=52400 npx @krishp/scout`.

## Use it from your AI apps (MCP)

In Scout, open **Agents and CLI** and press **Connect** next to Claude Code, Codex, Cursor or Claude Desktop. Or from a terminal (with `npm install -g @krishp/scout`, or `npx @krishp/scout` in front of each command):

```sh
scout login                   # sign the CLI in, in your browser
scout install claude-code     # or codex, cursor, claude-desktop
```

Then ask your AI app "who are the best fits in my latest hunt?". Tools: `list_hunts`, `get_hunt`, `search_companies`, `get_company`, `search_people`, `ask`, and `run_hunt` (the only one that spends your app calls and AI usage). Each app gets its own sign-in in `~/.scout/agents`; its config only names the command.

## Use it from a terminal

```sh
scout hunts                               # your hunts, with what each found
scout hunt <id> [--all]                   # companies, column values and people
scout companies [words] [--hunt <id>] [--status passed|unclear|left_out|any]
scout company <id>                        # one company, with quotes and people
scout people [words] [--hunt <id>] [--with-email]
scout ask "<question>" [--hunt <id>]      # Scout's chat, with sources
scout run <hunt id>                       # find more companies
scout status | logout | --version
```

Exit codes: 0 ok, 1 error, 2 usage, 3 not signed in, 4 Scout not running.

## Good to know

- Sign-in sessions last 30 days and renew while Scout runs.
- Scout's database has its own password, made on your computer and kept in `~/.scout/pg.json` (only you can read it).
