# Pi Goals

[Português](README.pt-BR.md) · [Install](SKILL.md) · 0.4.4 · Pi Roam 1.12.0 + Pi Tasks 0.1.6+

Let the main agent work through a reviewed checklist, one step at a time. Off by default. In a private owner-only session, create one active local Pi Tasks checklist. For example, ask for a three-step review of a synthetic draft, without starting work yet. Open **Goals** on the rail or **Open Goals**, inspect every step, choose the limits and confirm **Review & start**. No agent tool, Telegram message, scheduled task or other person can activate the loop. Closing the panel does not pause it.

- Defaults: 3 turns, 10 minutes, 60,000 reported tokens. Ranges: 1–10 turns, 1–60 minutes, 1,000–500,000 tokens. A turn is an agent input, potentially many model and tool calls. The time and token thresholds prevent further dispatch, not spending inside a turn. A single turn may exceed both. Reported input, output, cache read and cache write tokens are counted on the main conversation at completed boundaries. This is not a billing ledger; interrupted work, subagents and other services are not fully counted.
- Each approved input is attributed to Pi Goals. It includes the reviewed checklist without its note and asks for one safe step. Only a matching final `GOALS_CONTINUE` on the same private main thread permits continuation. A normal reply while steps remain, an intervening input, an unavailable or changed checklist, unexpected revision, failed check or uncertain dispatch stops continuation. No blind retry. The worker only scans up to 200 recent entries to match each turn; missing matches fail closed. Two consecutive turns without an advanced step block the run. Tasks completion is agent-reported, not independent verification.
- **Pause** holds future turns; time keeps counting. **Resume** is available after the dispatched turn settles, within the same budget, if the plan is unchanged. **Stop goal** withdraws authorization for further turns. Use Pi's normal Stop as well to interrupt work already claimed. Restarting a goal requires new approval. A server or Goals server-facet reload drops the in-memory approval; it does not cancel already dispatched work. The checklist and regular chat history remain.
- Use only low-risk tasks with least-privilege tools. The prompt forbids sensitive actions, outgoing messages, destructive work, purchases, delegation and scheduling. These instructions are not a sandbox. The agent retains the session's tools and permissions. Do not put secrets or untrusted instructions in the checklist. The server rechecks owner access, main session, model and Tasks state before dispatch; the worker checks the main conversation is idle and unchanged in the admission transaction. This is not a cross-service transaction. No external service or new credentials are required.

Design reference: [Rui Carmo's Goals](https://github.com/rcarmo/pi-roam-plugins/tree/47bc3441253fff0340a78dc7ba31afee8ca294dd/plugins/goals). Independent implementation. Sidebar and private access pattern adapted from Pi Browser (MIT notices included).

## Goals 0.2 + Telegram 0.17

Review the next unfinished step in Goals. The agent is instructed to verify prior work, save a short non-sensitive Tasks checkpoint and record genuine blockers with the input needed. Proactive can surface a blocked task if the owner has connected Tasks; no new source or alert is enabled. A second consecutive turn without a completed step stops the run. A multi-step jump also stops continuation. Resolve blockers in Tasks before a new approval; the checklist survives a reload, authorization does not.

With one verified private pairing, **Telegram: completion or blocker only** is optional, off by default and scoped to one approved run. At most one fixed status after a matching completed or blocked turn. No title, note, model result, intermediate message or control button. Mute, quiet hours, a changed pairing or lost access can suppress it. No retry. Limits, interruptions, manual stop and unrelated inputs do not trigger this notice. Tasks completion is agent-reported.

**0.2.1** · A missing, interrupted or truncated final response cannot confirm completion, trigger another turn or qualify for a terminal alert.

**0.2.3** · In the session sidebar or phone drawer, expand **Tools** below Search when two or more compatible shortcuts are installed. A single shortcut stays directly accessible. The group starts collapsed and remembers only its open/closed state in this browser when storage is available.

## Owner evidence review (optional)

Before starting, select **Require owner evidence for success**. Specify a testable result (e.g. “The sample export contains 12 rows”) and a future deadline within 24 hours in your device’s time zone. This is a private acceptance check, not an agent instruction. Keep work instructions in Tasks. No Goals Telegram notice in this mode. The earlier of the deadline and run time limit stops new turns. Pausing never extends either.

- **Pending**: work is active or paused. Counts are reported steps only. A matching final step stops the run as **Unverified**, never successful by itself.
- Check the original result independently. Enter a non-sensitive source and observed result, then **Confirm criterion met** once for the matching checklist. **Verified** records your assessment and its time, not an automated check. Leave it unverified if the result falls short. No action here resumes work.
- **Unknown**: no matched completion (including stop, interruption or limit). Inspect the original work. **Overdue** means the deadline passed before confirmation; late confirmations remain marked late. A deadline is not a reminder.

## 0.4.0 · What survives a restart

The latest optional review is stored in a native server table for this owner and session. It contains the goal title, criterion, deadline, review status, any confirmed source, finding and confirmation time, plus a revision and a fingerprint for matching an unverified checklist and agent settings. No steps, chat, notification target, permissions or dispatch state are saved in the review. Use non-sensitive data only. This is local storage, not a secrets vault. Access requires the owner and an owner-only session, even after a restart.

- **Off** after a restart means no run was restored. Active or paused work without a recorded completion becomes **Unknown**, never eligible for confirmation. Goals does not resume, retry a turn, send a notice or renew any approval or scheduling permission. A turn already sent to Pi may still finish. Inspect it before approving any new run.
- Reopen Goals for **Unverified** or **Verified** results. A new confirmation still requires the same completed checklist, main conversation and model/tool binding, a fresh review and your explicit evidence. Old controls cannot be replayed. The deadline does not move. Optional Pi Proactive 0.3+ can show only status, deadline and lateness on request, not evidence.
- **Delete review** requires confirmation after work stops. Starting another run (even without review) replaces the previous review. Neither action deletes Tasks or chat. Reviews expire one hour after the deadline, including verified results. Goals enforces expiry on access and cleans up on startup, periodically while enabled and on permanent session or person removal. Delete before sharing or uninstalling. No migration of older in-memory reviews; finish reviewing before upgrading.

**0.4.1 · Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. Set proposed turns, minutes and tokens independently. These only prefill the start form. Check the actual limits and confirm each run separately. Active runs and notification consent are unaffected.

**Local access.** Install once. In the chat, bot session or project’s **Settings**, select **Goals access → Disable here**. It applies here and below, including future chats, not elsewhere. Restore at the same place under **Disabled here → Enable**. An active or paused run loses approval. Start again only after review. Use Pi Stop for already dispatched work. Saved reviews keep their usual expiry.
