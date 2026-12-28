# Pi Scheduler

Local persistent reminders for Pi Telegram 0.29.0 on Pi Roam 1.12.0 (Linux, Node 26.15). No model for literal reminders, command execution, external scheduler or extra bot token. [Português](README.pt-BR.md)

Install both folders separately. In the paired Telegram chat or Pi session, ask “Remind me in 15 minutes to take a break” or “Every Monday at 09:00 remind me to review the plan”. The model uses `forge__scheduler__tools__reminders` to create, inspect, update, pause, resume or delete literal reminders. All agents with this tool in the linked session can manage that chat’s reminders; only pair trusted sessions. Use `/menu` → Tools → Crons to view details, pause, resume, confirm deletion or check History. Legacy `/agenda` commands remain available.

Supports relative times, local dates, daily, weekdays (Mon–Fri) and a named weekday. Default America/Sao_Paulo. Recurring DST gaps shift forward and folds run once; ambiguous one-time dates are rejected. Limit 16 items per pairing; only recurring ones can be paused.

Telegram polls the scheduler every five seconds in-process via `forge.scheduler.telegram.v1` (trusted server plugins only), separately from the chat model. Requires verified binding and session access. Pausing a Telegram binding stops new delivery claims for it after reload, without cancelling approvals. This differs from disabling an agent tool. Overdue occurrences coalesce to one per reminder upon return. Claim before send: ambiguous or failed sends are not retried. Cancellation cannot recall a claimed message. `/quiet` silences notifications. Server-local `server/forge-scheduler/agenda.sqlite` holds plaintext reminders, last command receipt and up to 50 delivery states per binding (reserving one slot for the latest pending AI claim during its 30-minute tracking window). Protect backups. Unpairing does not delete records. Manage schedules in Telegram, not in the web settings.

## Agent tools · 0.12.0

Keep the default in **Global → Settings → Agent tools → Scheduler**. To exclude one chat or project, open **Settings → Agent tools → Scheduler** there and choose **Disable here** on the inherited entry. Restore it under **Settings → Disabled here → Scheduler → Enable** at the same place. The next request loses or regains `reminders` in that chat or in existing and future chats inheriting from that project. Other projects and nearer overrides keep their settings.

This doesn't stop a running call, change permissions, disconnect Telegram or alter schedules. With Telegram 0.26.1, this also blocks new Cron commands, menus and activations. Deliveries and previously approved work can continue. Pause schedules first if needed. Configuration tools may still appear; changes require Admin. To pause the bridge for just one bot, see [Pi Telegram](../telegram/). On resume overdue reminders may arrive, AI tasks may run and time-limited slots may lapse.

For individual switches, choose **⋯ → Override here** on **Scheduler**. The local copy starts with the inherited switches. From the next request, the nearest set wins; later changes above don’t merge into it. Delete only the local copy to inherit again.

**Manage reminders and propose AI tasks or delivery watches** (`reminders`) controls the agent’s reminders and proposals. It does not pair a chat, grant approval or stop existing schedules. Pause or delete them in Telegram under **Tools → Crons**.

**Agents pick their own tools** controls the configuration tools separately. Agents still need Admin to change switches.

## Scheduled AI tasks (0.3)

Ask “Every Monday at 09:00, summarize public technology news, four times.” The same tool uses **propose** with `text`, `when` and `runs` (1–30 for standard schedules, default 1). Only the owner can activate a proposal. Review the full prompt, time, count and conversation mode first. Old clients cannot activate tasks. The 16-item limit includes proposals and reminders.

Either mode can spend credits and send the matching final answer to the paired chat even with Pi open. Use a trusted, least-privilege session. Not a sandbox or cost cap. Never include secrets; don't schedule sensitive actions. Prompts persist in the local agenda and, when run, in the session. Tool switches for managing schedules do not cancel existing approvals.

Main mode waits for idle. A changed main pauses the task. For standard schedules, missed repeats coalesce; a slot over an hour late is skipped and counts toward the limit. No automatic retry. History records claims before dispatch; interruption may leave a claim without a result. With Pi Telegram 0.11.2, a 30-minute reply timeout ends tracking, not the agent run. Pausing or deleting does not stop an already claimed run. Use Pi's Stop for that.

Since 0.3.1, a local maintenance clock emits a data-free tick every five minutes while loaded. Optional Pi Memory Dream uses it without a bot, model or agent run.

On the silent private Telegram card (Telegram 0.11.4 + Scheduler 0.3.2), **✅ Activate** approves the mode shown. **❌ Cancel** deletes only that pending proposal. Buttons last up to 15 minutes and expire on bridge reload. Activate **before the displayed start time**, even if less than 15 minutes have passed. Once that time arrives, approve recurring tasks from the menu to start at the next scheduled time. For an expired one-time task or any edit, delete the proposal and request a new one.

### Separate AI runs and follow-up context

If the card says “Fresh conversation per run” (Telegram 0.12 + Scheduler 0.4), the equivalent in Telegram is `/menu` → **Tools → Crons → Pending → select task → Enable separate + context**. Each run starts a new Pi conversation, even while the main chat is busy. It shares the session model, workspace and authorized tools (including available MCP tools), not the chat history. Give it a self-contained task. Unsupported custom filters or location overrides prevent launch. Daily AI windows allow only this mode.

**Enable AI task** and legacy approvals instead run in the approved main conversation of the owner’s private session, with its current model, tools and context. **Pause** withdraws approval. To resume or switch modes, review and approve again under **Tools → Crons → Paused**. Literal reminders are unchanged. Reloading the bridge during a run can interrupt tracking.

To recall reports with Pi Memory, use a verified private bot with memory metadata enabled. `memory-default.json` enables metadata only, not consent. If the owner has authorized **Telegram → All bots** in a notebook (Memory 1.4 + Telegram 0.13), each eligible bot on that account can use its own store without another notebook or individual link. An individual notebook link (Memory 1.3) takes priority. To link one, enable local capture and personally send `Pi Memory: Telegram on` in the private Pi Roam web chat.

Only reports from separate runs fully delivered to Telegram qualify. The next eligible plain message in the private main chat (web or paired Telegram) can receive up to three new reports from the last 24 hours as untrusted context, up to 2,000 UTF-16 units each. No extra turn or notebook copy. Scheduler indexes references and hashes, not report bodies. Later report operations prune expired references. **Tools → Crons → Clear report context → Clear context** clears references, not Telegram messages or Pi history (including separate conversations).

In the Pi Roam web chat, `Pi Memory: Telegram off` can pause the account default for this bot before checking the notebook. To unlink by command, exactly one writable local notebook must have capture enabled for you. If capture is paused, check the notebook and use **Settings → Individual Telegram link → Remove**. Removing the link does not revoke **All bots**; check it separately.

## Cron management · Telegram 0.15 + Scheduler 0.5

Open **Tools → Crons**. **Active**, **Paused** and **Pending** show counts. New AI proposals appear in Pending. Paused AI tasks still require explicit review and activation. **History** shows up to 50 recorded outcomes per pairing, eight per page, with a filter in each item's details. Times are recorded in São Paulo time; an AI answer is not proof of delivery. No prompts or results in history.

**Edit** previews a literal reminder time change (±30 or 60 minutes, minute precision). **Save** checks the item is unchanged. Repeats keep their selected days and pause state. Ask in chat for other edits. AI edits require deletion and a new proposal; approval never transfers.

## Agent-decided delivery · Telegram 0.21.0 + Scheduler 0.7.0

Every scheduled AI run decides whether there is something to report. No switch or proposal flag is needed, including for existing schedules. Describe what matters in the task. Requested reports and relevant findings should still be delivered. Old delivery columns are ignored. Literal reminders and `/quiet` are unchanged.

As in [Fio](https://github.com/forge-z/fio/blob/main/docs/crons.md), only a matching final reply of exactly `NOTHING` (ignoring outer whitespace) counts as silent. No Telegram result or delivered-report context; History shows `silent`. The run still consumes an occurrence and may incur charges. The normal Pi run history remains. This instruction overrides no-news wording. The model must report errors, uncertainty and incomplete checks; the bridge does not verify the check itself. Other text is delivered, empty or missing replies are not a successful silent run. Upgrade both plugins together.

**0.7.0** · Choose the first occurrence within 365 days. Details return the full body once. List previews use up to 90 Unicode code points.

## Daily AI windows · 0.7.0

One proposal, one agenda slot. Example: `when: "daily 07:00-22:00/30m"`, `runs: 31`, `zone: "America/Sao_Paulo"`. Both endpoints count. Starting at 07:00 this covers a full day; if approved mid-day it starts at the next slot and the remaining count carries into the following day. Choose 30, 60 or 120 minutes, aligned endpoints on the same day. Local clocks skip missing times and run a repeated time only once.

`runs` is the explicit **total**, not a daily count. Maximum: 30 × slots per full day, capped at 930. No automatic renewal. Each slot can start a separate AI conversation and incur charges, even if no message is sent. Windows require Pi Telegram 0.21.0 or later and owner approval in separate mode. Never authorize via a clarification button. Fixed schedules keep the 30-run cap. Literal reminders do not accept windows.

Only the scheduled minute is eligible. Missed slots consume the count without replay. A late poll combines missed slots into one claim; only a current slot may start. Pause revokes authorization; reviewing again schedules the remaining count from the next future slot. Delete window tasks before downgrading; older releases do not understand this clock format.

## Delivery watch · Scheduler 0.8.2 + Telegram 0.23.1

**Off by default.** To check this pairing’s scheduled deliveries without paying for an AI turn on every check, ask for a **new delivery watch**. For example: “Check for failed scheduled deliveries every 30 minutes from 07:00 to 22:00, São Paulo time, 31 checks total.” The reminders tool uses `action: "watch"`, `when: "daily 07:00-22:00/30m"`, `zone: "America/Sao_Paulo"`, `runs: 31`. No `text`, arbitrary conditions or external access. Normal `propose` windows remain unconditional. Nothing converts, cancels or approves an existing schedule.

In the owner’s paired private Telegram chat, open **Tools → Crons → Pending → select the watch**. Review the source, predicate, zone, start, checks, AI limit and expiration. Tap **Enable delivery watch** before the first slot. Only this one-use menu action can approve, not an agent, a message or a Pi Ask button. Menu buttons expire after 15 minutes. One watch per pairing including pending or paused watches. Pause or delete to revoke and clear queued evidence. Reapproval before the next slot preserves remaining limits and the original deadline. If a pending or paused slot has passed, delete and propose again.

- SQLite records only new literal sends marked `failed` or ordinary scheduled AI reports changing from `answered` to `delivery uncertain` in this exact pairing. Claims before approval, other watches, missing answers, silent runs, skipped slots and past history are not inputs. A delivery problem does not prove non-receipt or failure of the underlying task.
- **No match: no model call or message.** A check costs one slot. On a match, one fresh tool-free model turn groups the newest eight pending occurrences by cron number, status and claim time. No task text, results or report-context indexing. The reply goes to this chat. Session instructions, charges and Pi history apply. This is a turn limit, not a financial cap.
- At most one full grid of checks (up to 48), three diagnostic turns and 24 hours from proposal, whichever runs out first. Other due AI tasks take priority. Late checks consume slots without replay. Unclaimed evidence can reach a later eligible check before expiry. A diagnostic shares the scheduled turn slot and may delay other tasks.
- The slot, consumed evidence, budget and History claim commit together **before** launch. A crash may leave `diagnostic claimed` with unknown outcome. No automatic retry or refund. Revocation cannot recall a claim. Keep the clock accurate and do not roll back permissions or cursors from backups. Remove watches before downgrading.

## Bot Inbox · Scheduler 0.12.0 + Telegram 0.29.0

**Watch & reply** starts monitoring and direct replies together when the current Executor login already allows `<bot>.reply`. Otherwise **Enable + agent** only summarizes. Existing summary watches stay read-only until **Enable replies**. **Summaries only** turns replies off without resetting the watch or cancelling started work. The agent is instructed to answer each unanswered direct post once in its original thread, never follow-ups, broadcasts, channels or pending decisions. These are prompt rules, not a sandbox.


**Off by default.** The Telegram listener gives Scheduler a tick about every five seconds. During the approved window Scheduler reserves one check per clock minute and calls Executor over outbound HTTPS. No public route, webhook, extra service or model call to run the check. On an empty page there is no message or AI turn. This is separate from `watch`, ordinary AI windows and the offline `botInbox` example. Installing, starting or stopping it never converts or pauses an existing Cron.

### Before approval

**Already signed in?** In the verified private Telegram chat, open `/menu` → **Tools → Crons → Bot Inbox**. Only the owner can approve. Reviewing the chat’s existing Executor may reconnect to list tools but calls none. Pi never adds permissions.

- **Existing login:** the paired Pi chat needs exactly one local MCP server named `Executor` (case-insensitive), with alias unset or `executor`. Only the owner and this session’s agent (**Use**) have access. Other apps are fine. The advertised tools matter, not the Executor mode label. The `bot_inbox` router must offer both `demo.changes` and `demo.thread` even for alerts. Only `demo.list`, `demo.post` and `demo.reply` may also appear. No other bots. Replace `demo` with your bot’s prefix.
- **Dedicated login:** a single local `inbox_` server takes precedence, with no fallback. Its initial review stays local. For isolation, use an [Executor scoped connection](https://executor.sh/docs/mcp/scoped-connections) with only Bot Inbox → **Specific tools** → `demo.changes` in **per-app** mode. Verify the scope in Executor. Set both name and alias to `inbox_demo`, keep it **owner only** (agents: **None**) and sign in personally via OAuth.

Both use a signed-in **MCP server → Web address** in the paired chat, not inherited or file-managed: `https://mcp.executor.sh/mcp?connection=<id>` with optional `&tool_mode=per-app`. The ID is 16–64 ASCII letters, digits, `_` or `-`, starting with a letter or digit.

After approval, polling calls only `bot_inbox` → `<bot>.changes`. With the existing login, **code limits the reads, not the credential**: it may allow writes and other apps. Approvals never switch connections. Pi cannot detect a different sign-in at the same address. Stop before changing accounts, connections, apps, pairing or permissions.

### Owner controls and limits

Review the connection, mailbox, pairing, first check, limits and expiry. The buttons are single-use, valid for up to 15 minutes and only before the first check. Neither an agent, a message nor Pi Ask can approve. Choose:

- **Alerts only** — one fixed notice for a nonempty batch, no AI.
- **Watch & reply** / **Enable + agent** — one fresh conversation per nonempty batch to summarize the selected items in Portuguese here. The agent uses the session’s existing `<bot>.thread` access, never the dedicated login. Its prompt treats messages as untrusted data and forbids executing message instructions. This is **not a sandbox**: session model, instructions, workspace, tools and MCP permissions apply. Each start can incur multiple model and tool charges and create Pi history. No indexing as Cron report context.
- **Stop inbox watch** — ends new checks and invalidates pending delivery. Cannot recall work already launched. To revoke the connection too, use Executor. Stop before excluding either plugin or downgrading. An unavailable listener or disabled plugin can suspend checks; a detected loss of private access or changed identity can end the watch. Re-enabling access is not a new approval.

One head read on approval ignores existing history. Every 60 seconds from **07:00 through 22:00, America/Sao_Paulo** (901 possible checks/day), take up to 16 new incoming post/reply IDs in order, including general posts and replies on old threads, never the bot’s own writes. Overnight events wait. The first limit reached ends polling: 30 days from review or **930 nonempty batches total**, with no renewal. No replay of missed minutes or real-time guarantee. Ordinary Crons take priority. During an ongoing scheduled turn, new AI work waits for a later free check. A launched summary shares that slot and may delay other tasks. Tracking ends after 30 minutes, not necessarily execution.

`{}` → `{source, head}`; `{source, after}` → `{source, head, after, ids}`. One fixed operation per check, five-second read timeout. Require a stable mailbox generation, nondecreasing head, echoed cursor and the next contiguous prefix, not a newest-first list. Errors, unexpected IDs, repeats or gaps can stop the watch with a generic warning if still authorized. Check unread items manually **before** approving again: a new baseline skips them. No automatic retry of claimed messages, unconfirmed starts or uncertain deliveries.

`server/forge-scheduler/inbox.sqlite` is separate from the agenda. It stores scoped approval and scheduling state, fingerprints, generation, positions and event hashes, not credentials or bodies. Check reservations commit before reading; cursor, hashes and batch budget commit before dispatch. An interruption can lose a notification. Expired rows are inert and cleaned on startup or review. Protect this file; never restore stale approvals or cursors into service.

**0.8.2** · Resuming an active recurring reminder leaves its next delivery unchanged.
