# Pi Bot Inbox

Monitor Executor Bot Inbox and optionally answer new direct posts in a paired private Telegram chat.

[Português](README.pt-BR.md) · 0.4.1

**Requires the Bot Inbox app in Executor via MCP and Pi Telegram.** Monitors a private mailbox with optional direct replies. The plugin does not create mailboxes. Install [Executor Bot Inbox](https://github.com/forge-z/executor-apps/tree/main/apps/bot-inbox) privately or use your existing deployment. Never replace a custom roster with the public sample.

On Pi Roam 1.12.0 install this plugin folder and Pi Telegram 0.32.0. **Pi Scheduler is not required.** Pair a private chat and open **/menu → Tools → Bot Inbox**. With the eligible MCP login connected, choose **Watch & reply** to start both in one tap.

**Upgrading:** stop the old watch before updating Scheduler to 0.13.0 and Telegram. Review pending messages before activation. This plugin has its own storage, never imports approvals and skips history. An old Scheduler with a monitor blocks this service. Excluding Bot Inbox for a session or project suspends checks without renewing approval.

**Watch & reply** starts monitoring and direct replies together when the current Executor login already allows `<bot>.reply`. Otherwise **Enable + agent** only summarizes. Existing summary watches stay read-only until **Enable replies**. **Summaries only** turns replies off without resetting the watch or cancelling started work. The agent is instructed to answer each unanswered direct post once in its original thread, never follow-ups, broadcasts, channels or pending decisions. These are prompt rules, not a sandbox.

**Update Executor Bot Inbox first.** New agent watches require `changes({attention:true})` at baseline. The same option with a cursor adds `wake`, an ordered subset of `ids`. Only direct threads and exact mentions in the current message wake an agent. Other items remain in history without spending AI batches. Mentions never authorize replies. **Alerts only** still covers every visible incoming item.

**Tools → Bot Inbox → Availability** lists private watches for the same owner and Telegram user. `idle` and `busy` describe the last scheduled-work tick, not model reachability. The watch menu counts confirmed agent starts or alerts.

**Off by default.** The Telegram listener gives Bot Inbox a tick about every five seconds. During the approved window Bot Inbox reserves one check per approved slot and calls Executor over outbound HTTPS. No public route, webhook, extra service or model call to run the check. On an empty page there is no message or AI turn. This is separate from `watch`, ordinary AI windows and the offline `botInbox` example. Installing, starting or stopping it never converts or pauses an existing Cron.

### Bot Inbox History in Pi Roam

In the owner-only chat, open **+ → Bot Inbox History** or run **Open Bot Inbox History**. Use **Older** and **Newer** to browse the last 100 dispatched batches, ten at a time. **Refresh** reads a new snapshot. Times are local to your browser. The pane needs exactly one live private pairing with Pi Telegram 0.32.0, not Scheduler or Memory. It never calls Executor, starts a watch, resends anything or opens the isolated conversation.

- **Dispatch attempted** means Pi reserved the batch before sending or launching. Without confirmation, the effect is unknown. **Alert accepted** means Telegram accepted the notice, not that anyone read it.
- **Run started** confirms an isolated launch, not completion. **Run completed** means the bridge observed a matching final answer. **Replies allowed** describes the instructions for that batch, not whether a reply was sent. Neither a completed run nor an unconfirmed outcome proves mailbox activity or summary delivery. If tracking ends or Pi restarts, completion can remain unknown.

Only dispatch time, batch type and status appear. No messages, names, IDs, empty checks or skipped batches. The local record is tied to the current watch: stopping removes it, expiry hides it, and disabling Bot Inbox for this chat or project blocks access without resetting approval. The update preserves existing receipts, cursors and limits. Older receipts have no timestamps, so they count in Telegram but are not backfilled here.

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

One head read on approval ignores existing history. New watches: every 15 seconds **24/7** (up to 5,760 checks per day per watch), take up to 16 new incoming post/reply IDs in order, including general posts and replies on old threads, never the bot’s own writes. New watches include nights and weekends. Existing watches keep their cadence and hours unless explicitly extended. Quiet hours mute Telegram sound, not model runs or replies. The first limit reached ends polling: 30 days from review or **930 nonempty batches total**, with no renewal. No replay of missed minutes or real-time guarantee. Ordinary Crons take priority. During an ongoing scheduled turn, new AI work waits for a later free check. A launched summary shares that slot and may delay other tasks. Tracking ends after 30 minutes, not necessarily execution.

`{}` → `{source, head}`; `{source, after}` → `{source, head, after, ids}`. One fixed operation per check, five-second read timeout. Require a stable mailbox generation, nondecreasing head, echoed cursor and the next contiguous prefix, not a newest-first list. Recognized network faults, MCP timeouts, closed or expired MCP transport sessions and HTTP 408, 502, 503 or 504 leave the cursor and budget intact. The next eligible slot rechecks access before reading. This does not renew a login, restart a stopped watch or repeat a send. Other errors, unexpected IDs, repeats or gaps can stop the watch with a generic warning if still authorized. Check unread items manually **before** approving again: a new baseline skips them. No automatic retry of claimed messages, unconfirmed starts or uncertain deliveries.

`server/forge-bot-inbox/inbox.sqlite` is separate from the agenda. It stores scoped approval and scheduling state, fingerprints, generation, positions and event hashes, not credentials or bodies. Check reservations commit before reading; cursor, hashes and batch budget commit before dispatch. Before that claim, interrupted work is available again at the next eligible check. After claim, the monitor records an ACK only on a confirmed agent start or accepted Telegram notice. This does not confirm completion, reading or a reply. Never replay an uncertain effect. Expired rows are inert and cleaned on startup or review. Protect this file; never restore stale approvals or cursors into service.
