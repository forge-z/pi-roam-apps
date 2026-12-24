# Install Pi Scheduler 0.6.0

With consent, verify Pi Roam 1.10.0, Node 26.15 and Pi Telegram 0.16.0. Review code and run `node --test *.test.mjs` with the Pi package resolvable. Install only the scheduler folder. Check loaded status. Ask before reloading an active bridge. Check the reminders tool using action list, then `/menu` → Tools → Crons privately; do not send a real reminder without permission. See README for retention and delivery limits.

For optional AI schedules use Scheduler 0.3 with Telegram 0.11. Explain model/tool access, potential charges and Telegram result delivery. Check that a proposal stays paused until the person reviews and enables it via the inline card or Tools → Crons. Never approve one on their behalf. Ask before any live test.

The local maintenance tick is independent of Telegram and carries no data. Do not enable Memory Dream as part of Scheduler installation.
Pi Telegram 0.11.2 tracks each dispatched AI task for 30 minutes (15 in 0.11.0–0.11.1). This is not a hard execution limit.

For inline approval, pair Telegram 0.11.4 with Scheduler 0.3.2. Run `node --test tests/cron-approval.test.mjs` at repository root. Never click Activate for the owner.

Cron continuity: pair Telegram 0.12 and Scheduler 0.4; optional Memory 1.3 requires private local opt-in and personal Telegram pairing. Run `node --test tests/cron*.test.mjs` at repository root. Explain fresh conversations, shared tools, retained Pi history, 24h report references and Clear report context. Existing approvals keep main mode. Never enable schedules or set a pin on behalf of the owner. Ask before live tests or interrupting a running bridge.

For Telegram 0.15 + Scheduler 0.5, run the repository's `tests/agenda.test.mjs` with both plugins. Verify counts, filtered history, time previews and stale-save rejection in isolation. Check Active, Paused, Pending and History in the private menu only with consent. Never activate proposals for the owner. Ask before updating each plugin; avoid interrupting tasks or invalidating open approvals.

Install Telegram 0.16 and Scheduler 0.6 together for conditional AI delivery. Verify `tests/cron-approval.test.mjs`, `tests/agenda.test.mjs` and `tests/cron-continuity.test.mjs` from the repository root. Existing schedules default to Always. Only the owner chooses Delivery in Telegram. Do not change approvals or delivery settings on their behalf. A silent run still consumes one occurrence; distinguish it from muted notifications and failed checks.
