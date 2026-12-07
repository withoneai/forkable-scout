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
