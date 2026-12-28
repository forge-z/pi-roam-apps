---
name: install-pi-scheduler
description: Install the local scheduler for private Telegram reminders and approved AI tasks.
---

# Install Pi Scheduler 0.8.7

With consent, verify Pi Roam 1.12.0, Node 26.15 and Pi Telegram 0.26.7. Review code and run `node --test *.test.mjs` with the Pi package resolvable. Install only the scheduler folder. Check loaded status. Ask before reloading an active bridge. Check the reminders tool using action list, then `/menu` → Tools → Crons privately; do not send a real reminder without permission. See README for retention and delivery limits.

Run `node --test tests/agenda.test.mjs tests/cron*.test.mjs` at the repository root. Verify history, stale edits, inline approvals and private binding checks with synthetic fixtures. Explain possible charges and retained Pi history. A 30-minute tracking timeout does not end an agent run. Check that silent runs count without sending reports and that literal reminders still deliver.

Only the owner may activate proposals. Use the owner’s language (`en` or `pt-BR`). **✅ Activate** / **✅ Ativar** approves the displayed mode. The card lasts up to 15 minutes, expires on bridge reload and cannot activate a task once its displayed start time arrives. For a fresh conversation, the equivalent is **Tools → Crons → Pending → select task → Enable separate + context**: session model, workspace and authorized tools, no chat history. **Enable AI task** uses the main conversation and its context. After a missed start, menu approval schedules the next recurrence; a missed one-time task needs a new proposal.

Explain 24-hour report references and **Tools → Crons → Clear report context → Clear context**. Telegram memory metadata alone is not consent. An individual notebook link takes priority over owner-approved **All bots**, which uses separate bot stores. In the Pi Roam web chat, `Pi Memory: Telegram off` can pause inheritance for this bot; unlinking by command requires exactly one writable local notebook with capture active for that person. Show **Settings → Individual Telegram link → Remove** and check **All bots** separately.

The maintenance tick is independent of Telegram and carries no data. Do not enable Dream, grant memory consent, change schedules or interrupt running tasks or pending approvals. Ask before live tests or restarting.

0.8.7 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. Choose the first occurrence within 365 days. Details return the full body once. List previews use up to 90 Unicode code points. Verify AI delivery after 50 intervening reminders in a synthetic agenda.

For daily AI windows use Scheduler 0.8.7 and Telegram 0.26.7 together. Verify the full range, interval, total slots, timezone and potential cost before requesting owner approval. Separate mode only, no automatic renewal. Test with synthetic data only. Never activate for the owner. Remove window tasks with permission before downgrading.

Delivery watch (Scheduler 0.8.7 + Telegram 0.26.7): leave off. Run `node --test plugins/scheduler/delivery.test.mjs tests/cron-delivery.test.mjs` at repository root with synthetic fixtures. Explain `watch` versus ordinary `propose`, the exact local scheduled delivery predicate, silent no-model checks, one daily grid, three tool-free turns maximum, 24-hour expiration from proposal, costs and unknown outcomes after interruption. Only the private owner taps Enable delivery watch. Never convert a schedule, approve, replay or restore permissions on their behalf. No live Bot Inbox or remote MCP integration; no credential changes. Upgrade both plugins together with approval.

Bot Inbox (0.8.2) is an **offline adapter only**. Run `node --test inbox.test.mjs` here with synthetic fixtures. Check the code has no inbox action, grant, reader, timer or sender in either live facet. Do not wire a session tool, copy credentials, create permissions or switch an existing schedule to this adapter. It cannot monitor a real inbox or save existing AI calls. Before any future integration, require the scoped read-only stream, exact private owner review, live access checks and rollback safeguards described in the README.

**0.8.2** · Resuming an active recurring reminder leaves its next delivery unchanged.

**Agent tools (0.8.7).** From the repository root, run `node --test tests/scope-switches.test.mjs tests/exclude-bridge.test.mjs` with synthetic fixtures. Keep Global intact. Explain **Settings → Agent tools → Scheduler → Disable here** on an inherited entry in a chat or project, then **Settings → Disabled here → Scheduler → Enable** there to restore. With Telegram 0.26.7, this affects new `reminders` calls, Telegram Cron commands, menus and activations, not nearer overrides, existing approvals or work in progress. Explain **Override here** for individual switches and deleting only that local copy to inherit again. Distinguish Telegram’s owner-set local `disabled` field: stopping that binding can defer or lose delivery without cancelling schedules. Check `reminders` independently of **Agents pick their own tools**. Do not change live settings or roles without approval. Do not pair a chat or change any schedule. Switching off this tool does not revoke approvals or stop deliveries.
