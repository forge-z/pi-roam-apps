# Pi Usage

[Português](README.pt-BR.md) · 0.2.0 · Pi Roam 1.12.0, Linux, single trusted server account. Disabled until configured. Shows provider-reported **percent used**, not estimated token cost. No Pi OAuth credential access. Each CLI uses its own subscription login, which can differ from Pi's.

Open the existing cost figure for monochrome bars, sample time and reset times (browser time). Integration targets Pi 1.12's cost popup DOM, not a supported detail slot. It disappears if the markup changes. Only the Pi owner can read the web remote. With Pi Telegram 0.26.1, Status (`/status` or menu) includes the same available quotas in verified private owner sessions, with resets in São Paulo time. Enabling a source also shares those counters with all such linked Telegram chats unless hidden in Telegram 0.26.1+. Telegram retains sent messages. No extra buttons or agent tools.

## Quota pace · 0.2.0

The web popup shows the percentage left for each reported window. Where the source provides a reset and duration (Codex `windowDurationMins` or Claude `five_hour` / `seven_day`), it also compares use with the fraction of the window elapsed. **pts/h** means percentage points used per hour. At this average rate the popup estimates when you would reach the limit, or how much you would use by reset. For example, 50% used two hours into a five-hour window means 25 points/hour and an estimated two hours to the limit.

These are **linear estimates**, not provider forecasts: they assume a fixed window starting at zero and steady use. Rolling limits, bursts or delayed counters may not follow that pattern. Calculations use the displayed sample time, not the time you reopen a cached reading. Missing or inconsistent timing, or less than one minute elapsed, means no projection. No token costs, saved history, extra requests or new Telegram fields are involved. Existing refresh and opt-in rules still apply.

## Optional setup

1. With permission, install this plugin directory. As the server OS user, create `~/.pi-usage` (0700). Only use trusted executables and a private home. Install the CLIs separately; this plugin does not download or sign in to either. Do not send credentials to the agent.
2. **ChatGPT**: put the verified native [Codex](https://developers.openai.com/codex/app-server/) executable (not a wrapper or symlink) at `~/.pi-usage/codex` (0700). Sign in interactively with ChatGPT using that executable and its default home. Review its user configuration first. The web popup and Telegram share a two-minute in-memory cache of Codex results, including failures. On a cache miss, Usage starts `codex app-server` over stdio, checks `account/read` and requests `account/rateLimits/read` only for ChatGPT. No prompt or model request. Timeout: 5s. The CLI can contact OpenAI and manage its own login.
3. **Claude**: in your signed-in [Claude Code status line](https://code.claude.com/docs/en/statusline), set `statusLine` to `{"type":"command","command":"node /absolute/path/to/claude-status.mjs"}` using trusted absolute Node and script paths, quoted as needed. Preserve existing settings; do not replace an existing status line without consent. This changes the CLI display. The helper reads status JSON on stdin, writes only valid quota counters and reset times to `~/.pi-usage/claude.json` (0600), and prints a short status. Usage reads only this local snapshot, which expires after 15 minutes. New samples require Claude Code to be running and emitting subscription data. No background Claude queries.
4. Create `~/.pi-usage/enabled.json` (0600) with `{"codex":true,"claude":true}` for the desired sources only. Omit a source or use false to disable. Delete the file to disable both. Remove the Claude hook separately to stop snapshot writes; delete its snapshot if desired. The web cost popup checks quotas when it opens and every minute while open. In Telegram, open **Status** or tap **Refresh** to check again. Missing, expired or unsupported windows are hidden, not shown as zero.

Run `node --test *.test.mjs` with the matching Pi package, plus `tests/usage.test.mjs` from the repository root. Tests use synthetic data and a fixture executable. Verify actual plan windows against each signed-in CLI before relying on them.

**0.1.3** · A pending sample is discarded if the source settings are removed during the read. This does not enable either client.

**0.1.3** · The Codex client reports the current plugin version.

**0.1.4 · Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. Show or hide quota details in the web cost popup. This never enables a CLI. Telegram Status is separate. In Telegram 0.26.1+, `"usage":false` skips the quota check. To hide quotas on all bots, review per-bot exceptions: an explicit `"usage":true` on a bot overrides the account default of `"usage":false`.

**0.1.9 · Disable here.** In a project or chat, use **Settings → Usage access → Disable here**. Restore with **Disabled here → Enable** at the same place. Blocks new web and Telegram Status reads (Telegram 0.26.1+). Does not change account sources.
