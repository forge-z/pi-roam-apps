# Pi Telegram

Continue the main conversation of an existing Pi Roam session from one private Telegram bot chat. Text by default, one bot per session, one allowlisted user per bot. No public endpoint or webhook: the Pi server long-polls the Telegram Bot API. Use a dedicated bot. The plugin will not remove an existing webhook.

[Português](README.pt-BR.md) · 0.32.1 — Optional Pi Scheduler 0.14.0: ask for private reminders in natural language.

## Setup (Linux, Pi Roam 1.12.0)

1. Install the absolute `plugins/telegram` directory from a trusted checkout through Pi Roam's plugin controls. Confirm `forge.telegram` is loaded. It stays idle until configured. Use a trusted session with a working model and minimal tool permissions.
2. Create a bot in @BotFather and confirm your own numeric Telegram user ID independently. Identify the target Pi session ID and your own Pi person ID, not a workspace, conversation number or display name. An agent can identify the current session and signed-in sender for you. Never give it the token.
3. From this folder, in a private terminal as the Pi service user, run:

```bash
bash configure.sh /absolute/path/to/pi-data SESSION_ID PERSON_ID TELEGRAM_USER_ID
```

Use the current Pi instance data folder (the folder containing `server/` and `workers/`, typically `$HOME/.local/share/pi/pis/default`). Replace placeholders. **Do not append the token.** Enter it at the hidden prompt. For a bot with topics enabled, append the numeric topic ID as the fifth argument; when omitted, only unthreaded messages are accepted. No topic is created automatically. Repeat for other distinct bot/session pairs, up to 32. The script verifies the token and webhook status and refuses duplicates. Use `PI_NODE` to select the Node executable if needed.

4. Wait 10 seconds and send `/start` from the authorized chat. This confirms the Telegram link, not the session. Close that session's web tabs, send a short test question and verify a reply. Open the same session in Pi Roam to check the conversation. With it open, send another question on Telegram: the notification setting should stay the same. A new web question must not ping Telegram. No backlog of suppressed replies is sent later.

## Security and operation

- This is an administrator-configured gateway to an agent with real tools. Pair **only your own** verified IDs. Incoming messages have plugin identity, not the person's identity. The plugin checks the configured Pi person's read/send grants; it does not authenticate a separate Pi login on Telegram. Anyone controlling the paired Telegram account can act through the session. Never use with untrusted co-tenants or share secrets in messages. Bot chats are not end-to-end encrypted.
- `DATA_DIR/server/forge-telegram/bots.json` is **plaintext**. By default it holds an array of `{session, person, user, token, topic?}`. IDs except `topic` are strings. The helper creates a private directory and a 0600 file. Keep the data volume persistent and protect backups. Processes and agents with filesystem access as the Pi user may access this file; use an isolated service account and restrict agent filesystem access. Do not commit or paste it. Config is re-read every five seconds. Revoke compromised tokens via BotFather. Disable the plugin only to disconnect all bots.
- Only original private input from the configured chat, sender and topic is accepted. No groups, forwarded messages or approval of agent permissions. The owner can activate scheduled AI proposals via dedicated buttons. No web transcript is exported. Only a matching final answer is sent, not tool output streams. Review requests for approvals in Pi Roam.
- One in-flight update per bot. A checkpoint records the offset and pending metadata, not message text. Pi receives a stable request ID; the final answer must match the per-update plugin author tag. On restart, pending work depends on Telegram retaining the unacknowledged update. Old messages before first activation are ignored. A pending interactive response expires after 60 minutes. Outbound delivery favors no duplicates: the offset is saved before sending, so ambiguous failures may lose a reply. Read the Pi transcript if delivery fails. A 409 means check for another poller or webhook; 401 means check the bot token. Do not share raw HTTP logs.

## Pause one bot · 0.26.1

In the bot session or project, choose **Settings → Telegram access → Disable here**. To restore, use **Disabled here → Enable** at the same place. Wait for idle first. The listener stops on its next check, normally within five seconds. **Do not send commands while paused**: queued messages can run on resume.

**Optional server-side stop.** If the binding is disabled in the file, **Enable** cannot override that choice. Wait for the bot to be idle. As the owner, use a private terminal to add `"disabled": true` to **that binding only** in `bots.json` (the array or one entry in `bots`, never `defaults`). Preserve the IDs, topic, token or secret reference and other settings. Save atomically as the service user with mode 0600. Remove the field or use `false` to resume. Changes take effect on reload, normally within five seconds. No restart or new pairing.

- While paused, the bot doesn't poll Telegram, offer integrations or claim Scheduler work. Unchanged bots stay connected. A paused row still reserves the bot and session. Invalid settings, duplicate bindings or missing secrets stop **all** listeners until corrected. Don't downgrade with paused bindings: older versions may ignore the flag in arrays or reject the object format.
- **Pause is not cancellation.** Work or sends already started may finish. Menus, follow-ups and tracking can lapse. Pausing doesn't delete schedules, approvals or journal entries. To suspend an approved schedule, review **Tools → Crons** first. On return, overdue reminders may arrive, approved AI tasks may run and missed slots may expire.
- The same binding resumes at its saved offset. **Don't send messages or commands while paused**: Telegram can retain unprocessed updates and Pi may act on them after resume. Pending turns may resume or expire; reserved outbound replies aren't replayed. Check Pi and Cron history before retrying. Never reset or roll back the journal. Pi Backups preserves the flag but rejects journals with pending turns.

## Optional defaults for current and future private bots · 0.26.0

**No migration.** Keep the array for the old behavior. To opt in, the owner can edit `bots.json` locally while idle. Keep a protected copy, the service owner and mode 0600. Wrap the **entire existing array** as `bots` in `{"bots": [...], "defaults": [...]}`. In `defaults`, add one entry like this, replacing the placeholders with the exact strings from a trusted binding:

```json
{
  "person": "PI_PERSON_UUID",
  "user": "TELEGRAM_USER_ID",
  "menu": "complete",
  "progress": false,
  "usage": false,
  "receipts": false,
  "quiet": {"start": 22, "end": 7, "zone": "America/Sao_Paulo"}
}
```

- Only the five preferences shown are eligible. `"usage":false` skips the optional Usage query and counters in Status. It does not change web preferences or sign in to a source. Include just the ones you want. **Both** Pi person and Telegram user must match, across sessions and projects. `configure.sh` preserves either format; new bots inherit without copying values.
- A bot's own field wins independently, including `false`. For example, add `"menu":"essential", "receipts":true, "quiet":false` to one bot to keep just `/menu`, allow receipts and skip the inherited schedule while still inheriting progress. A local schedule replaces the entire interval. `/quiet` still mutes. Remove a bot field to resume inheritance or remove the defaults entry to stop sharing. Without either setting, menu is essential, progress and receipts are on, and there is no schedule.
- Never put credentials, session or topic, attachments, memory, follow-ups, public updates or permissions in `defaults`. Their separate rules and approvals do not change. Invalid settings, unknown fields in the object format or duplicate account entries pause all bots. Limit: 32 accounts, 32 bots, 64 KiB total. Save atomically. Use Pi Backups 0.3.0 or newer with this format. Before downgrading, review each bot's preferences and return to the array without `quiet:false`.

## Verification

Run `node --test *.test.mjs` with the matching Pi Roam package resolvable. Tests use synthetic data, Pi Roam’s test server and scripted model, a mocked Bot API, presence changes, access filters, restart checkpoints and routing. No Telegram credentials are needed. Live verification requires step 4.

## Typing and reactions

👀 means Pi received the message, not that the task succeeded. The bot tries once on the first pending check, on the last message of a batch. A final reaction can replace it. No receipt for muted chats, quiet hours, reactions, already submitted turns restored after restart, or immediate replies. Set `"receipts":false` to disable just this indicator. Failed receipts do not replace or suppress the reply.

For authorized turns the bot sends `typing` immediately and every four seconds while Pi works. It stops on completion, timeout or shutdown. Only mute (`/quiet` or the menu) and configured quiet hours silence normal replies. Open web tabs do not affect sound. Web-originated turns remain in Pi.

For ordinary acknowledgements (`ok`, `entendi`, `beleza`) or a single emoji the bridge tries one native reaction on the triggering message. A standalone emoji on the first line can accompany a longer text reply. Questions and common requests for literal output stay text. A failed reaction falls back to the original text. This is a delivery rule, not Fio's separate MCP tool.

Where the Bot API delivers `message_reaction` updates, an added emoji from the paired user on a recent bot reply may start a new turn. The bridge remembers only the latest 512 reply targets and 160-character excerpts in RAM per binding. It ignores unknown messages, removals, other senders and previous conversations. Telegram may restrict incoming reaction updates; private-chat delivery is not guaranteed.

## Conversation delivery (0.2)

Replies are sent without quoting the incoming message. Short answers use native bold, inline code and fenced code entities, not arbitrary HTML. Responses over 4,000 UTF-16 units stay literal and split safely. Whitespace-only chunks are skipped; `/file` keeps the original text when available. Telegram formatting rejection (400) falls back to literal text.

One polling response can combine up to four adjacent authorized texts (512 characters each, within two seconds of the first). No artificial wait: separately polled messages remain separate. Commands, replies, reactions and mismatched senders or topics break a batch. The checkpoint pins the batch boundary without storing text. Only final correlated answers are sent. No session-wide stop or live drafts.

## 0.9 controls and optional binding fields

`/menu`, `/start` or `/help` opens buttons. `/status` checks session access and last delivery. `/quiet` silences alerts until `/sound`. Controls wait behind active work and never grant permissions. A timeout warns the user but does not stop the shared session.

`/file` returns the cached reply for this conversation as TXT. The next text reply for this conversation clears the cache **before** the send attempt. If delivery fails or the text exceeds 100,000 UTF-16 units, `/file` has neither reply. Otherwise the cache lasts up to ten minutes in memory and clears on reload.

In a private binding object, optionally add:

- `"quiet":{"start":22,"end":7,"zone":"America/Sao_Paulo"}` (local hours, exclusive end). `"progress":false` disables private progress notices.
- `"media":true` allows JPEG/PNG photos, PDF, TXT, CSV, Markdown, JSON and OGG messages, 5 MiB each. A random local path and caption go to the agent, not a model attachment. Tools on that machine must be able to access the file. No built-in transcription, execution or forwarding to another service. Treat all bytes as untrusted. Up to 20 files per bot under `server/forge-telegram/inbox-BOTID`, private mode, cleaned after an hour while media polling runs. Purge leftovers manually after disabling. The transcript can retain captions, paths and extracted data.
- `"memory":true` adds mapped IDs to sender metadata for single text messages. It does not grant Pi Memory consent. For an **individual notebook link**, enable local capture in exactly one writable local notebook for your account, then send `Pi Memory: Telegram on` yourself in the matching Pi Roam web chat. The server requires one verified listener for that session and person. Changing accounts requires fresh consent. Older numeric pins still work. The link allows rule-based preferences and local recall, including manual notes. The automatic hook excludes project recall, AI review, reactions, batches, files and configuration commands from Telegram. Normal agent tools are unaffected. `/memory` only shows instructions. See **All bots** below for account consent and how to disconnect.
- Instead of `token`, set `"secret":"pi_telegram_main"` and mount the plain token read-only at `/run/secrets/pi_telegram_main`. Only `pi_telegram_` plus letters, digits, underscores and hyphens allowed. This keeps it out of the persistent config, not out of reach of processes with the same file access. No automatic migration. The setup helper still creates inline bindings. A missing secret or invalid config pauses all listeners.

The paired private chat shows only `/menu` by default. Optional `"menu":"complete"` lists shortcuts too. English buttons update one message; only the latest panel works and expires after 15 minutes of inactivity or a reload. Tools → Crons (with Pi Scheduler) manages reminders; ask the model in chat to create or change them. Tools → Notifications toggles sound. Close removes the menu, not the conversation.

**Model and Thinking** are at the top of `/menu`. Select a provider (if more than one), then a model. Thinking lists the supported effort levels. A tap changes the paired main conversation and session default, including on the web; changing provider may change billing. Requires Configure as well as Read and Send. If the main conversation or choice changed, reopen the picker. Typed `/model` and `/thinking` also work. The bot never receives provider credentials in a button.

Optional Pi Exa 0.2.0 alerts: enable per managed monitor in Exa. The verified private pairing receives counts and failure notices only, respecting mute and quiet hours. Changing the chat or topic requires opting in again. No new command, forwarding of articles or model call.

With Scheduler 0.3, **Tools → Crons** also lists AI proposals. Proposals stay inactive until the owner approves. Check the task number, prompt, schedule, run count and conversation mode first. Never approve secrets or sensitive actions. Each run uses the private session's model and tools, may cost money and sends its matching non-silent final reply here even when Pi is open. **Pause** withdraws approval for future runs.

Version 0.11.3 supports optional Pi Proactive count-only alerts. Automatic alerts require Pi Scheduler 0.3.1+ and owner approval for the exact verified pairing in Proactive. No new commands. Muted, quiet or busy sessions defer unclaimed alerts.

With Telegram 0.11.4 and Scheduler 0.3.2, new AI proposals can arrive as silent private cards. **Activate** approves only the task and mode shown on that card. **Cancel** deletes only that pending proposal. The buttons expire after 15 minutes or on bridge reload. **The card can activate the task only before the displayed start time**, even if the buttons have not expired.

If the card is unavailable, review the task under **Tools → Crons → Pending**. At or after the displayed start, activating a recurring task from the menu recalculates its next run. An overdue one-time task needs a new proposal. Delivery watches have a separate approval process below.

### Account memory default (0.11.5)
With explicit owner consent, place `memory-default.json` alongside `bots.json` (server account, mode 0600) with `person` and `user` matching the two string fields in the authorized binding. Only matching entries without a `memory` setting inherit `true`. Explicit settings, including `false`, win. Removing the file stops metadata inheritance. This file enables sender metadata only. It does not grant or revoke Pi Memory consent, link a notebook or enable Dream.

### Separate AI runs and follow-up context

With Telegram 0.12 and Scheduler 0.4, a card that says **Fresh conversation per run** corresponds to **Tools → Crons → Pending → select the task → Enable separate + context**. **Enable AI task** runs in the main conversation with its context instead. Daily AI windows allow only separate mode.

A separate run starts a new conversation without the main transcript, even when the main chat is busy. Give it a self-contained task. It still uses the session model, workspace and authorized tools (including available MCP tools). This is not a sandbox. Unsupported custom filters or location overrides block the run. Earlier main-mode approvals stay in that mode. To switch, pause and approve again in **Tools → Crons**. No automatic retry. Tracking ends after 30 minutes, not execution. Literal reminders are unchanged.

Report context is optional. It requires a verified bot with memory metadata and either an individual link with local capture active (Pi Memory 1.3) or active **All bots** inheritance (below). Only separate runs fully delivered to Telegram qualify. The next eligible plain message in the private main chat (web or paired Telegram) can receive up to three new reports from the last 24 hours as untrusted context, up to 2,000 UTF-16 units each. No extra turn or notebook copy. Scheduler indexes references and hashes, not report bodies. Later report operations prune expired references. **Tools → Crons → Clear report context → Clear context** clears references, not Telegram messages or Pi history (including separate conversations). Reloading the bridge during execution can lose tracking.

### One approval for private bots (Memory 1.4 + Telegram 0.13)

Off by default. As the owner, open a Pi Memory notebook in a verified private Telegram session on the web. Select **Telegram → All bots**, check the account suffix, choose **Enable for all bots** and confirm. Only a direct owner action in the web panel can grant this. Existing and future private bots matching the same Pi owner and Telegram account must have memory metadata enabled (explicitly or by `memory-default.json`). No groups, shared sessions or ambiguous pairings. Each eligible bot gets its own local store scoped to session, bot, account and topic. No notebook, local capture setting or individual link is required for that bot. Notebook contents are neither imported nor shared. An individual notebook link takes priority.

New single Telegram texts can save recognized preferences and explicit safe notes (100 total per binding) and recall relevant entries. No retroactive scan, project access, paid AI review or Dream.

**To stop recall, check both settings.** In the matching Pi Roam web chat, `Pi Memory: Telegram off` can pause inheritance for this bot before checking the notebook. It can remove an individual link only if exactly one writable local notebook has capture active for you. If capture is paused, check the notebook and use **Settings → Individual Telegram link → Remove**. Removing the link does not revoke **All bots**.

Under **Telegram → All bots**, the owner can use **Pause default here** or **Resume default here** for this bot. **Turn off default** keeps saved entries and individual links. **Turn off and erase all bot notes** deletes this owner's inherited stores, not chats or notebooks. Keep server backups private.

Optional [Pi Usage](../usage/): Status and `/status` show available plan usage and reset times (São Paulo) in verified private owner sessions. No extra buttons. Only enable these sources if sharing counters with your linked Telegram chats is acceptable.

## Cron management · Telegram 0.15 + Scheduler 0.5

Open **Tools → Crons**. **Active**, **Paused** and **Pending** show counts. New AI proposals appear in Pending. Paused AI tasks still require explicit review and activation. **History** shows up to 50 recorded outcomes per pairing, eight per page, with a filter in each item's details. Times are recorded in São Paulo time; an AI answer is not proof of delivery. No prompts or results in history.

**Edit** previews a literal reminder time change (±30 or 60 minutes, minute precision). **Save** checks the item is unchanged. Repeats keep their selected days and pause state. Ask in chat for other edits. AI edits require deletion and a new proposal; approval never transfers.

## Agent-decided delivery · Telegram 0.21.0 + Scheduler 0.7.0

Every scheduled AI run decides whether there is something to report. No switch or proposal flag is needed, including for existing schedules. Describe what matters in the task. Requested reports and relevant findings should still be delivered. Old delivery columns are ignored. Literal reminders and `/quiet` are unchanged.

As in [Fio](https://github.com/forge-z/fio/blob/main/docs/crons.md), only a matching final reply of exactly `NOTHING` (ignoring outer whitespace) counts as silent. No Telegram result or delivered-report context; History shows `silent`. The run still consumes an occurrence and may incur charges. The normal Pi run history remains. This instruction overrides no-news wording. The model must report errors, uncertainty and incomplete checks; the bridge does not verify the check itself. Other text is delivered, empty or missing replies are not a successful silent run. Upgrade both plugins together.

## Goals 0.2 + Telegram 0.17

Review the next unfinished step in Goals. The agent is instructed to verify prior work, save a short non-sensitive Tasks checkpoint and record genuine blockers with the input needed. Proactive can surface a blocked task if the owner has connected Tasks; no new source or alert is enabled. A second consecutive turn without a completed step stops the run. A multi-step jump also stops continuation. Resolve blockers in Tasks before a new approval; the checklist survives a reload, authorization does not.

With one verified private pairing, **Telegram: completion or blocker only** is optional, off by default and scoped to one approved run. At most one fixed status after a matching completed or blocked turn. No title, note, model result, intermediate message or control button. Mute, quiet hours, a changed pairing or lost access can suppress it. No retry. Limits, interruptions, manual stop and unrelated inputs do not trigger this notice. Tasks completion is agent-reported.

## Replies and scheduled reports (0.18)

Use Telegram **Reply** in a private owner session. The main agent receives the referenced text or caption as untrusted context, separate from the new message. A selected excerpt must match the parent at Telegram’s UTF-16 offset; only that excerpt is passed. Only one embedded parent from this user or bot in the same private chat and topic since binding is eligible. No history fetch, forwarded or protected source, nested reply chain or quoted media download. If a reference cannot be verified, the agent may need clarification. Quoted content can enter Pi conversation history and reach the model. Reply turns are not batched or tagged for automatic Pi Memory processing. Only the new message can invoke bridge commands. Outgoing replies remain unquoted.

Successful scheduled AI reports contain the answer directly. Failure, timeout and skipped-run notices retain the task number. Silent outcomes and confirmed report context are unchanged.

**0.18.1** · While the binding is unverified, the bridge skips reminder claims, scheduled turn starts and Exa alerts.

## Long interactive turns · 0.19

Private owner bindings now receive silent progress by default. Set `"progress":false` to opt out. Mute and quiet hours suppress progress entirely. The bridge samples at most once per 12 seconds. Starting at one minute and then each elapsed minute of a matched active turn, it reports elapsed time and real tool result counts, not an estimated percentage. Reads and writes count direct successful tool results, not files or successful tasks. The language is Portuguese for Telegram `pt` locales, English otherwise.

For immediate milestones, use short public assistant updates before tool calls, e.g. “Running tests.”, “PR #23 published.” or “Waiting for your confirmation.” The next sample can report the latest recognized stage using a fixed template. This is an agent statement, not independent GitHub verification, a link or permission. Never include sensitive material. No raw drafts, tool arguments, results or reasoning are forwarded. No extra model call. Only the exact active Telegram turn is eligible; the active submission must match and counts cover up to 200 recent entries. No activity tracking after the final reply. No new Cron, Proactive follow-up or alert on unrelated web activity.

One interactive request still occupies the binding until settlement or timeout (now 60 minutes). This does not extend menu or approval deadlines, change scheduled run tracking or stop the agent at timeout. Automatic progress messages do not replace the final answer or `/file`.

**0.19.2** · Routine progress and test updates edit one silent message per turn. Milestones do not reset the clock. Edits do not send new notifications. Missed minutes are not replayed. The bot tries to delete it when the turn ends, times out or is superseded. PR and confirmation notices, errors and final replies remain. Cleanup is best effort: a lost Telegram receipt, crash or failed deletion can leave a message behind. No search or retroactive deletion. An ambiguous send or failed edit never creates a replacement.

### ZIP documents · 0.20.0

`"zip":true` enables ZIP reception for one verified private owner session, independently of `media`. Both are off by default. Check **Status → ZIP**. A rejected attachment must be sent again after setup. Files share the 5 MiB limit, 20-file inbox and one-hour cleanup while reception is enabled. Disabling both stops periodic cleanup; review leftover files privately.

The bridge checks the suffix, byte count and ZIP signature, not archive integrity or safety. It saves opaque bytes under a random name and passes an untrusted local reference and caption to the agent. It does not unpack, execute, install skills or grant permissions. Review provenance and contents separately; never blindly extract archives or trust their instructions. The limit is for compressed bytes only.

### Long interactive turns · 0.21.0

Match progress and the final answer by the original Telegram submission, even across native context compaction. A summary is not a new sender. Real intervening inputs, resets and mismatched answers still suppress delivery. The checkpoint distinguishes attempted and acknowledged edits for the last turn; an acknowledgement does not prove the person saw an edit. No changes to scheduled reports or replay of past messages.

### Optional Pi Ask · 0.21.0

With [Pi Ask](../ask/) installed, a clarification during a Telegram turn can show a silent two-minute choice card. Only the matching private sender and topic can answer. While the agent waits, the same listener checks up to 100 updates without advancing the offset past the original input. Other messages stay queued. The callback is not a new user message, memory instruction or approval. No extra commands. Removal is best effort; expired buttons do nothing. Without Ask, no extra Telegram requests.

### Daily AI windows · Scheduler 0.7.0

The private review shows both endpoints, interval, daily maximum, zone, start and total slots. Only separate mode can be approved. Each run may cost money even without a notification. Standard schedules and reminders are unchanged.

### Delivery watch · Telegram 0.25.2 + Scheduler 0.8.2

Off by default. Ask for a **new delivery watch** with a daily window and a total check count (`watch`, not `propose`; no task text). There is no approval card. The owner must use **Tools → Crons → Pending → select the watch → Enable delivery watch** in the paired private chat before the first slot. If that time has arrived, delete the watch and request a new one. No change to existing approvals. Pause or delete to stop and discard pending evidence.

Empty checks cost a slot but send nothing and use no AI. Only new failed reminder sends or uncertain scheduled AI report deliveries in this pairing qualify. One fresh tool-free diagnostic gets up to eight cron IDs, statuses and claim times, no bodies. No report context or automatic retry. At most one daily grid, three turns and 24h from proposal. Session instructions, model charges, shared scheduled turn capacity and Pi history apply. `diagnostic claimed` does not confirm delivery. Upgrade both folders together.

### Pi Bot Inbox

[Pi Bot Inbox](../bot-inbox/) is a separate plugin. It requires the Bot Inbox app in Executor via MCP and Pi Telegram 0.32.0+. Open **Tools → Bot Inbox**, not Crons.

**Tools → Bot Inbox → Availability** lists private watches for the same owner and Telegram user. `idle` and `busy` describe the last scheduled-work tick, not model reachability. The watch menu counts confirmed agent starts or alerts. Use Pi Bot Inbox 0.4.0.

### Optional subagent follow-ups · 0.32.1

**Off by default.** With owner approval, set `"followups":true` on the intended private bot binding. Check **Status → Subagent follow-ups** before starting work. This switch only changes delivery. It does not start an agent, change tools or authorize actions. For short tasks prefer native `wait: true` so the result stays in the original turn.

If you expect a follow-up, ask for an initial text reply. A successful **reaction-only** first reply ends tracking. A reaction accompanied by text does not.

A new, single, unquoted text can start one watch in an idle owner-only session. If the main agent starts **one to sixteen fresh native subagents in that turn**, including parallel spawns in one script, the original reply can close normally. The bridge can send one more message: the main agent's last settled answer after **every** child reports. Intermediate main answers stay in Pi Roam, even when reports arrive out of order or several settle together. If reports overtake the initial poll, only the verified completion may arrive. No forwarding of child messages, tools, thinking or web turns. A verbatim copy of any whole child answer is suppressed; this is not a content filter for what the main agent writes.

- The worker observes new Durable submissions, the exact set of successful spawn conversation IDs and each child's assignment and ownership. Each report must be admitted in the commit that completes its own carrier. The worker checks native authors and the settled answer ID for every input. No inference from message wording, names alone or timestamps.
- In the default single-round mode, an unrelated input, reset, later-turn spawn, seventeenth child, fork, reused child, failed or missing report, ambiguous group or changed binding, access, sharing, workspace, main, model, location or (for a later follow-up) Pi Tasks checklist revision cancels delivery. The optional Tasks check uses the owner's read access; no checklist content is saved or sent. Any later Telegram update takes priority, including commands. No watch for batches, replies, attachments, reactions, scheduled work or recovered requests.
- Checks run after empty long polls (normally up to 25 seconds apart), for up to 60 minutes from the request. Limit: 400 entries per checked conversation and one plain-text message up to 4,000 UTF-16 units. Sound settings apply. The watch lives in memory; reloads and interruptions can lose it. The checkpoint reserves delivery before the one send attempt, without message bodies. No retry, replay, `/file` cache or backlog for follow-ups. If uncertain, check the session in Pi Roam.

**0.23.1** · Whitespace-only chunks are no longer sent as separate messages.

### Extended rounds · 0.24.0

With separate owner approval add `"followupRounds":true` alongside `"followups":true` on one private pairing. Off by default. While reports are still pending, up to three more single plain texts from that same verified owner, bot and topic can join the watch. This is one group, not parallel inboxes: a new request can add fresh children (sixteen total), and the main agent can assign up to two further rounds per child after its prior report. Each additional input must match its own Durable request, author and answer. Each new assignment requires a distinct native carrier and its exact report. Old, unrelated or forked children never qualify. No extra agent work starts automatically.

**When reports arrive before the first answer:** if every report settles to the original Telegram answer, that answer can be delivered once instead of being discarded as mixed input. With extended rounds, the same run can also include up to 16 verified notes to main from those children and new instructions while a child is working. Several instructions can share one child answer and one report. Only the main synthesis is sent, never a separate note or raw report. An unrelated input still blocks delivery. Progress on the same Tasks board is allowed for this original answer only; a different board or loss of access blocks it. Later follow-ups still require an unchanged revision.

The original 60-minute clock, private session, access, plan, model and size guards still apply. Only one final main synthesis is eligible, never an ordinary reply again. Typed `/status`, `/menu`, `/help`, `/quiet` and `/sound` can preserve the watch; other commands, callbacks, unproven inputs and ambiguity can still interrupt it. A new input arriving after the result is already ready can supersede it. No replay after a reload. **Status** shows the live checkpoint and last recorded problem, not a read receipt.

The private journal records the start time of an observed pending return and the latest interrupted or uncertain attempt, without answers or titles. A lost live watch cannot be resumed from this metadata. Optional Pi Proactive 0.4.0 can review these signals with separate owner opt-in. If no pending work was observed before an interruption, there may be no signal.

### Public in-turn updates · 0.31.0

Off by default. With separate owner approval, set `"commentary":true` on a private bot with progress enabled. During a new single Telegram text request or one photo with a caption (when media is allowed), eligible provider-marked **commentary** can appear in both the main session and the originating private chat. It remains visible as silent plain text, separate from the temporary minute counter, fixed milestones, final reply and optional subagent returns. `/status` shows **Public updates** and the last batch's Telegram confirmations versus reserved slots. This is not a read receipt.

Using **Reply** no longer silences these updates when the parent is verified in the same private chat and topic. The original text or selection is still untrusted. Only the assistant’s public update goes to the original chat, without attaching the photo or quoting the parent. Neither replies nor photos start delegated return watches or automatic memory capture.

Only completed assistant steps before tools with a single text block carrying pi-ai v1 `phase: commentary` qualify. The worker checks the active input within 200 entries. No unmarked drafts, reasoning, tool payloads, child replies, other web activity, recovered requests, batches, invalid references, albums, photos without captions or other attachments. Recognized milestones use their existing templates. Providers without phase metadata keep the existing behavior. Some sensitive patterns are excluded; this is not a complete secret filter. Only pair a trusted personal chat.

The first sample is due after three seconds, then every 12 seconds while the turn remains active. At most four slots per turn and 700 UTF-16 units each. Short turns or updates between the last sample and the final reply may produce no separate notice. Quiet hours, mute and `"progress":false` suppress these messages. The checkpoint reserves an entry before the one send attempt and records counters, not the text. No retry or backlog. No additional model calls.

**0.25.2** · With Pi Proactive 0.6.0, a verified offer includes a stable owner/account fingerprint for **Universal settings**. The fingerprint is not an alert grant. The exact bot, person, user, topic and session still have to match the separately approved delivery target. No source or alert is enabled on upgrade.

With Usage 0.1.9 and Scheduler 0.13.0, chat exclusions also block Status quota reads and new Cron commands, menus and activations. Pause schedules separately before excluding Scheduler.

### History in Pi Roam

With Telegram 0.32.1, Scheduler 0.14.0 and Bot Inbox 0.4.0 can verify the active private binding for their history panes. Dispatch and answer signals carry no message text. A matched agent answer does not prove recipient delivery. History does not start monitoring, replay actions or require Memory.
