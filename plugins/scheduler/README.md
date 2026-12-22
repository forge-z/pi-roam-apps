# Pi Scheduler

Local persistent reminders for Pi Telegram 0.9.0 on Pi Roam 1.10.0 (Linux, Node 26.15). No model at delivery, command execution, external scheduler or extra bot token. [Português](README.pt-BR.md)

Install both folders separately. In the paired Telegram chat or Pi session, ask “Remind me in 15 minutes to take a break” or “Every Monday at 09:00 remind me to review the plan”. The model uses `forge__scheduler__tools__reminders` to create, inspect, update, pause, resume or delete literal reminders. No automatic agent runs. All agents with this tool in the linked session can manage that chat’s reminders; only pair trusted sessions. Use `/menu` → Tools → Crons to view details, pause, resume, confirm deletion or check History. Legacy `/agenda` commands remain available.

Supports relative times, local dates, daily, weekdays (Mon–Fri) and a named weekday. Default America/Sao_Paulo. Recurring DST gaps shift forward and folds run once; ambiguous one-time dates are rejected. Limit 16 reminders per pairing; only recurring ones can be paused.

Telegram polls the scheduler every five seconds in-process via `forge.scheduler.telegram.v1` (trusted server plugins only), separately from the chat model. Requires verified binding and session access. Disabling either stops delivery. Overdue occurrences coalesce to one per reminder upon return. Claim before send: ambiguous or failed sends are not retried. Cancellation cannot recall a claimed message. `/quiet` silences notifications. Server-local `server/forge-scheduler/agenda.sqlite` holds plaintext reminders, last command receipt and last 50 delivery states per binding. Protect backups. Unpairing does not delete records. No browser UI in this release.
