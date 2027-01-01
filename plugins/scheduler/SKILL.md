---
name: install-pi-scheduler
description: Install the local scheduler for private Telegram reminders and approved AI tasks.
---

# Install Pi Scheduler 0.15.0

**Cron history.** For Scheduler 0.15.0 on Pi Roam 1.12.0, use Telegram 0.32.0 for the read-only **+ → Cron history** pane. Run `node --test --test-concurrency=1 history.test.mjs` in this folder with synthetic data. Check owner-only access, a single verified pairing, rejection after sharing, chat/project exclusions, restoration and rotation of the latest 50 records. An older bridge cannot supply web history. Explain that local time is the claim/check time; a confirmed isolated or main dispatch is not completion, and a final reply is not proof of work or delivery. No IDs, prompts, error details or results in the pane. Keep management and approvals in Telegram.

With consent, verify Pi Roam 1.12.0, Node 26.15 and Pi Telegram 0.32.0. Review code and run `node --test *.test.mjs` with the Pi package resolvable. Install only the scheduler folder. Check loaded status. Ask before reloading an active bridge. Check the reminders tool using action list, then `/menu` → Tools → Crons privately; do not send a real reminder without permission. See README for retention and delivery limits.

Run `node --test tests/agenda.test.mjs tests/cron*.test.mjs` at the repository root. Verify history, stale edits, inline approvals and private binding checks with synthetic fixtures. Explain possible charges and retained Pi history. A 30-minute tracking timeout does not end an agent run. Check that silent runs count without sending reports and that literal reminders still deliver.

Only the owner may activate proposals. Use the owner’s language (`en` or `pt-BR`). **✅ Activate** / **✅ Ativar** approves the displayed mode. The card lasts up to 15 minutes, expires on bridge reload and cannot activate a task once its displayed start time arrives. For a fresh conversation, the equivalent is **Tools → Crons → Pending → select task → Enable separate + context**: session model, workspace and authorized tools, no chat history. **Enable AI task** uses the main conversation and its context. After a missed start, menu approval schedules the next recurrence; a missed one-time task needs a new proposal.

Explain 24-hour report references and **Tools → Crons → Clear report context → Clear context**. Telegram memory metadata alone is not consent. An individual notebook link takes priority over owner-approved **All bots**, which uses separate bot stores. In the Pi Roam web chat, `Pi Memory: Telegram off` can pause inheritance for this bot; unlinking by command requires exactly one writable local notebook with capture active for that person. Show **Settings → Individual Telegram link → Remove** and check **All bots** separately.

The maintenance tick is independent of Telegram and carries no data. Do not enable Dream, grant memory consent, change schedules or interrupt running tasks or pending approvals. Ask before live tests or restarting.

0.15.0 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. Choose the first occurrence within 365 days. Details return the full body once. List previews use up to 90 Unicode code points. Verify AI delivery after 50 intervening reminders in a synthetic agenda.

For daily AI windows use Scheduler 0.15.0 and Telegram 0.32.0 together. Use one window with any positive whole-minute interval and aligned same-day endpoints (e.g. `daily 08:00-09:00/20m` has four slots). Verify the full range, interval, total slots, timezone and potential cost before requesting owner approval. Separate mode only, no automatic renewal. Test with synthetic data only. Never activate for the owner. Remove window tasks with permission before downgrading.

Delivery watch (Scheduler 0.15.0 + Telegram 0.32.0): leave off. Run `node --test plugins/scheduler/delivery.test.mjs tests/cron-delivery.test.mjs` at repository root with synthetic fixtures. Explain `watch` versus ordinary `propose`, the exact local scheduled delivery predicate, silent no-model checks, one daily grid, three tool-free turns maximum, 24-hour expiration from proposal, costs and unknown outcomes after interruption. Only the private owner taps Enable delivery watch. Never convert a schedule, approve, replay or restore permissions on their behalf. No live Bot Inbox or remote MCP integration; no credential changes. Upgrade both plugins together with approval.

Bot Inbox is separate. It requires the Bot Inbox app in Executor via MCP and Pi Telegram. See the Pi Bot Inbox installation skill. Stop any legacy watch before upgrading; never migrate approvals.

**0.8.2** · Resuming an active recurring reminder leaves its next delivery unchanged.

**Agent tools (0.15.0).** From the repository root, run `node --test tests/scope-switches.test.mjs tests/exclude-bridge.test.mjs` with synthetic fixtures. Keep Global intact. Explain **Settings → Agent tools → Scheduler → Disable here** on an inherited entry in a chat or project, then **Settings → Disabled here → Scheduler → Enable** there to restore. With Telegram 0.32.0, this affects new `reminders` calls, Telegram Cron commands, menus and activations, not nearer overrides, existing approvals or work in progress. Explain **Override here** for individual switches and deleting only that local copy to inherit again. Distinguish Telegram’s owner-set local `disabled` field: stopping that binding can defer or lose delivery without cancelling schedules. Check `reminders` independently of **Agents pick their own tools**. Do not change live settings or roles without approval. Do not pair a chat or change any schedule. Switching off this tool does not revoke approvals or stop deliveries.
