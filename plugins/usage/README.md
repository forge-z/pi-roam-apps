# Pi Usage

[Português](README.pt-BR.md) · 0.1.7 · Pi Roam 1.12.0, Linux, single trusted server account. Disabled until configured. Shows provider-reported **percent used**, not estimated token cost. No Pi OAuth credential access. Each CLI uses its own subscription login, which can differ from Pi's.

Open the existing cost figure for monochrome bars, sample time and reset times (browser time). Integration targets Pi 1.12's cost popup DOM, not a supported detail slot. It disappears if the markup changes. Only the Pi owner can read the web remote. With Pi Telegram 0.26.1, Status (`/status` or menu) includes the same available quotas in verified private owner sessions, with resets in São Paulo time. Enabling a source also shares those counters with all such linked Telegram chats unless hidden in Telegram 0.26.1+. Telegram retains sent messages. No extra buttons or agent tools.

## Optional setup

1. With permission, install this plugin directory. As the server OS user, create `~/.pi-usage` (0700). Only use trusted executables and a private home. Install the CLIs separately; this plugin does not download or sign in to either. Do not send credentials to the agent.
2. **ChatGPT**: put the verified native [Codex](https://developers.openai.com/codex/app-server/) executable (not a wrapper or symlink) at `~/.pi-usage/codex` (0700). Sign in interactively with ChatGPT using that executable and its default home. Review its user configuration first. On demand, starts `codex app-server` over stdio, checks `account/read` and requests `account/rateLimits/read` only for ChatGPT. No prompt or model request. Timeout 5s, two-minute in-memory cache including failures. The CLI can contact OpenAI and manage its own login.
3. **Claude**: in your signed-in [Claude Code status line](https://code.claude.com/docs/en/statusline), set `statusLine` to `{"type":"command","command":"node /absolute/path/to/claude-status.mjs"}` using trusted absolute Node and script paths, quoted as needed. Preserve existing settings; do not replace an existing status line without consent. This changes the CLI display. The helper reads status JSON on stdin, writes only valid quota counters and reset times to `~/.pi-usage/claude.json` (0600), and prints a short status. It needs Claude Code to be running and emitting subscription data. No background Claude queries. Samples expire after 15 minutes.
4. Create `~/.pi-usage/enabled.json` (0600) with `{"codex":true,"claude":true}` for the desired sources only. Omit a source or use false to disable. Delete the file to disable both. Remove the Claude hook separately to stop snapshot writes; delete its snapshot if desired. Reopen the cost popup or refresh Telegram Status. Missing, expired or unsupported windows are hidden, not shown as zero.

Run `node --test *.test.mjs` with the matching Pi package, plus `tests/usage.test.mjs` from the repository root. Tests use synthetic data and a fixture executable. Verify actual plan windows against each signed-in CLI before relying on them.

**0.1.3** · A pending sample is discarded if the source settings are removed during the read. This does not enable either client.

**0.1.3** · The Codex client reports the current plugin version.

**0.1.4 · Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. Show or hide quota details in the web cost popup. This never enables a CLI. Telegram Status is separate: with Telegram 0.26.1, set `"usage":false` for an account or bot to skip that query.

**0.1.7 · Disable here.** In a project or chat, use **Settings → Usage access → Disable here**. Restore with **Disabled here → Enable** at the same place. Blocks new web and Telegram Status reads (Telegram 0.26.1+). Does not change account sources.
