---
name: install-pi-scheduler
description: Install the local scheduler for private Telegram reminders and approved AI tasks.
---

# Install Pi Scheduler 0.7.0

With consent, verify Pi Roam 1.12.0, Node 26.15 and Pi Telegram 0.21.0. Review code and run `node --test *.test.mjs` with the Pi package resolvable. Install only the scheduler folder. Check loaded status. Ask before reloading an active bridge. Check the reminders tool using action list, then `/menu` → Tools → Crons privately; do not send a real reminder without permission. See README for retention and delivery limits.

Run `node --test tests/agenda.test.mjs tests/cron*.test.mjs` at the repository root. Verify history, stale edits, inline approvals and private binding checks with synthetic fixtures. Explain model and tool access, possible charges, fresh conversations versus legacy main, retained Pi history, 24-hour report references and Clear report context. Only the owner may activate proposals. A 30-minute tracking timeout does not end an agent run. Check that silent runs count without sending reports and that literal reminders still deliver.

The maintenance tick is independent of Telegram and carries no data. Do not enable Dream, grant memory consent, change schedules or interrupt running tasks or pending approvals. Ask before live tests or restarting.

0.7.0 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. Choose the first occurrence within 365 days. Details return the full body once. List previews use up to 90 Unicode code points. Verify AI delivery after 50 intervening reminders in a synthetic agenda.

For daily AI windows use Scheduler 0.7.0 and Telegram 0.21.0 together. Verify the full range, interval, total slots, timezone and potential cost before requesting owner approval. Separate mode only, no automatic renewal. Test with synthetic data only. Never activate for the owner. Remove window tasks with permission before downgrading.
