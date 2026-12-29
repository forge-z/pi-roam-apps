# Pi Bot Inbox

Monitor Executor Bot Inbox and optionally answer new direct posts in a paired private Telegram chat.

[Português](README.pt-BR.md) · 0.2.1

**Requires the Bot Inbox app in Executor via MCP and Pi Telegram.** Monitors a private mailbox with optional direct replies. The plugin does not create mailboxes. Install [Executor Bot Inbox](https://github.com/forge-z/executor-apps/tree/main/apps/bot-inbox) privately or use your existing deployment. Never replace a custom roster with the public sample.

On Pi Roam 1.12.0 install this plugin folder and Pi Telegram 0.30.0. **Pi Scheduler is not required.** Pair a private chat and open **/menu → Tools → Bot Inbox**. With the eligible MCP login connected, choose **Watch & reply** to start both in one tap.

**Upgrading:** stop the old watch before updating Scheduler to 0.13.0 and Telegram. Review pending messages before activation. This plugin has its own storage, never imports approvals and skips history. An old Scheduler with a monitor blocks this service. Excluding Bot Inbox for a session or project suspends checks without renewing approval.

**Watch & reply** starts monitoring and direct replies together when the current Executor login already allows `<bot>.reply`. Otherwise **Enable + agent** only summarizes. Existing summary watches stay read-only until **Enable replies**. **Summaries only** turns replies off without resetting the watch or cancelling started work. The agent is instructed to answer each unanswered direct post once in its original thread, never follow-ups, broadcasts, channels or pending decisions. These are prompt rules, not a sandbox.

**Off by default.** The Telegram listener gives Bot Inbox a tick about every five seconds. During the approved window Bot Inbox reserves one check per clock minute and calls Executor over outbound HTTPS. No public route, webhook, extra service or model call to run the check. On an empty page there is no message or AI turn. This is separate from `watch`, ordinary AI windows and the offline `botInbox` example. Installing, starting or stopping it never converts or pauses an existing Cron.

### Before approval

**Already signed in?** In the verified private Telegram chat, open `/menu` → **Tools → Bot Inbox**. Only the owner can approve. Reviewing the chat’s existing Executor may reconnect to list tools but calls none. Pi never adds permissions.

- **Existing login:** the paired Pi chat needs exactly one local MCP server named `Executor` (case-insensitive), with alias unset or `executor`. Only the owner and this session’s agent (**Use**) have access. Other apps are fine. The advertised tools matter, not the Executor mode label. The `bot_inbox` router must offer both `demo.changes` and `demo.thread` even for alerts. Only `demo.list`, `demo.post` and `demo.reply` may also appear. No other bots. Replace `demo` with your bot’s prefix.
- **Dedicated login:** a single local `inbox_` server takes precedence, with no fallback. Its initial review stays local. For isolation, use an [Executor scoped connection](https://executor.sh/docs/mcp/scoped-connections) with only Bot Inbox → **Specific tools** → `demo.changes` in **per-app** mode. Verify the scope in Executor. Set both name and alias to `inbox_demo`, keep it **owner only** (agents: **None**) and sign in personally via OAuth.

Both use a signed-in **MCP server → Web address** in the paired chat, not inherited or file-managed: `https://mcp.executor.sh/mcp?connection=<id>` with optional `&tool_mode=per-app`. The ID is 16–64 ASCII letters, digits, `_` or `-`, starting with a letter or digit.

After approval, polling calls only `bot_inbox` → `<bot>.changes`. With the existing login, **code limits the reads, not the credential**: it may allow writes and other apps. Approvals never switch connections. Pi cannot detect a different sign-in at the same address. Stop before changing accounts, connections, apps, pairing or permissions.

### Owner controls and limits

Review the connection, mailbox, pairing, first check, limits and expiry. The buttons are single-use, valid for up to 15 minutes and only before the first check. Neither an agent, a message nor Pi Ask can approve. Choose:

- **Alerts only** — one fixed notice for a nonempty batch, no AI.
- **Watch & reply** / **Enable + agent** — one fresh conversation per nonempty batch to summarize the selected items in Portuguese here. The agent uses the session’s existing `<bot>.thread` access, never the dedicated login. Its prompt treats messages as untrusted data and forbids executing message instructions. This is **not a sandbox**: session model, instructions, workspace, tools and MCP permissions apply. Each start can incur multiple model and tool charges and create Pi history. No indexing as Cron report context.
- **Stop inbox watch** — ends new checks and invalidates pending delivery. Cannot recall work already launched. To revoke the connection too, use Executor. Stop before excluding either plugin or downgrading. An unavailable listener or disabled plugin can suspend checks; a detected loss of private access or changed identity can end the watch. Re-enabling access is not a new approval.

One head read on approval ignores existing history. Every 60 seconds **24/7** (up to 1,440 checks per day per watch), take up to 16 new incoming post/reply IDs in order, including general posts and replies on old threads, never the bot’s own writes. New watches include nights and weekends. Previous daytime approvals keep 07:00–22:00 São Paulo time unless explicitly extended. Quiet hours mute Telegram sound, not model runs or replies. The first limit reached ends polling: 30 days from review or **930 nonempty batches total**, with no renewal. No replay of missed minutes or real-time guarantee. Ordinary Crons take priority. During an ongoing scheduled turn, new AI work waits for a later free check. A launched summary shares that slot and may delay other tasks. Tracking ends after 30 minutes, not necessarily execution.

`{}` → `{source, head}`; `{source, after}` → `{source, head, after, ids}`. One fixed operation per check, five-second read timeout. Require a stable mailbox generation, nondecreasing head, echoed cursor and the next contiguous prefix, not a newest-first list. Timeouts and recognized network failures leave the cursor and budget intact for the next eligible minute. Other errors, unexpected IDs, repeats or gaps can stop the watch with a generic warning if still authorized. Check unread items manually **before** approving again: a new baseline skips them. No automatic retry of claimed messages, unconfirmed starts or uncertain deliveries.

`server/forge-bot-inbox/inbox.sqlite` is separate from the agenda. It stores scoped approval and scheduling state, fingerprints, generation, positions and event hashes, not credentials or bodies. Check reservations commit before reading; cursor, hashes and batch budget commit before dispatch. An interruption can lose a notification. Expired rows are inert and cleaned on startup or review. Protect this file; never restore stale approvals or cursors into service.
