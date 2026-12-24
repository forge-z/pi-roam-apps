# Pi Scheduler

Local persistent reminders for Pi Telegram 0.11.0 on Pi Roam 1.10.0 (Linux, Node 26.15). No model for literal reminders, command execution, external scheduler or extra bot token. [Português](README.pt-BR.md)

Install both folders separately. In the paired Telegram chat or Pi session, ask “Remind me in 15 minutes to take a break” or “Every Monday at 09:00 remind me to review the plan”. The model uses `forge__scheduler__tools__reminders` to create, inspect, update, pause, resume or delete literal reminders. All agents with this tool in the linked session can manage that chat’s reminders; only pair trusted sessions. Use `/menu` → Tools → Crons to view details, pause, resume, confirm deletion or check History. Legacy `/agenda` commands remain available.

Supports relative times, local dates, daily, weekdays (Mon–Fri) and a named weekday. Default America/Sao_Paulo. Recurring DST gaps shift forward and folds run once; ambiguous one-time dates are rejected. Limit 16 items per pairing; only recurring ones can be paused.

Telegram polls the scheduler every five seconds in-process via `forge.scheduler.telegram.v1` (trusted server plugins only), separately from the chat model. Requires verified binding and session access. Disabling either stops delivery. Overdue occurrences coalesce to one per reminder upon return. Claim before send: ambiguous or failed sends are not retried. Cancellation cannot recall a claimed message. `/quiet` silences notifications. Server-local `server/forge-scheduler/agenda.sqlite` holds plaintext reminders, last command receipt and last 50 delivery states per binding. Protect backups. Unpairing does not delete records. No browser UI in this release.

## Scheduled AI tasks (0.3)

Ask “Every Monday at 09:00, summarize open questions in this chat, four times.” The same tool uses **propose** with `text`, `when` and `runs` (1–30, default 1). Tap **Activate** directly in Telegram or use **Telegram → /menu → Tools → Crons → select task → Enable AI task**. Review the entire prompt, time and count. Pause to withdraw approval; re-enable manually. To edit, delete and propose again. A past one-time proposal needs replacing. Old clients cannot activate tasks. The same 16-item limit covers pending tasks and reminders.

Each run starts one turn in the approved main conversation of the owner's private session, with its current model, context and tools. This can spend credits and send the matching final answer to the paired chat even with Pi open. Use a trusted, least-privilege session. Not a sandbox or cost cap. Never include secrets; don't schedule sensitive actions. Prompts persist in the local agenda and, when run, in the session. Tool switches for managing schedules do not cancel existing approvals.

Busy sessions wait. A changed main pauses the task. Missed repeats coalesce; a slot over an hour late is skipped and counts toward the limit. No automatic retry. History records claims before dispatch; interruption may leave a claim without a result. With Pi Telegram 0.11.2, a 30-minute reply timeout ends tracking, not the agent run. Pausing or deleting does not stop an already claimed run. Use Pi's Stop for that.

Since 0.3.1, a local maintenance clock emits a data-free tick every five minutes while loaded. Optional Pi Memory Dream uses it without a bot, model or agent run.

With Telegram 0.11.4 and Scheduler 0.3.2, new AI proposals get a silent private Telegram card. **Activate** approves the displayed task; **Cancel** deletes only that pending proposal. Buttons expire after 15 minutes or a bridge reload. If unavailable, review in Tools → Crons. Sending a proposal never activates it.
