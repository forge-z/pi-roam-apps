---
name: install-pi-proactive
description: Install private follow-ups without enabling sources or notices.
---

# Install Pi Proactive 0.7.7

1. Ask before installation, upgrades or any restart. Review `plugins/proactive` at a trusted revision. Verify Pi Roam 1.12.0 and Node 26.15 with Temporal and SQLite. Run `node --test *.test.mjs`, strict TypeScript and `pi-roam plugin check . --json` in this folder with matching dependencies. Stop on failure.
2. Install only this folder via native controls. Optional integrations: Tasks 0.1.6+ for task signals and Scheduler 0.3.1+ for background checks. Automatic count-only alerts require **both Scheduler 0.3.1+ and Telegram 0.11.1+**, plus the owner’s confirmation under **Sources & alerts → Enable alerts** for one verified private pairing. Opening or refreshing the panel never sends alerts or replaces a Scheduler tick. Ask before reloading the bridge. Check loaded state and errors. No agent tools are added.
3. In a private session, have the owner open Proactive on desktop and mobile. Explain storage, timing and scope. Leave it off. Never enable sources, authorize alerts or change pairing on the person's behalf. With consent the owner can try a synthetic deadline due in an hour, snooze and remove it. No real Telegram delivery test without separate approval.
4. To stop, the owner uses Pause or Disable & clear before sharing or deleting a session. Report isolated tests separately from live checks. Do not delete the database.
5. In 0.2 check review lead, tomorrow at 09:00 São Paulo and blocked/overdue ordering with synthetic data. The extra overdue alert requires a separate per-item choice, off by default. Never opt in for the owner. Verify late first claims coalesce and existing records keep their original behavior.

0.2.3 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. Done applies to manual follow-ups and Dismiss to Tasks signals. A rejected storage update is not a successful change.

Verify the 0.2.3 session shortcut on desktop and phone: direct when installed alone, under **Tools** with other participating plugins. Check collapse and reopen without granting access or starting any operation.

0.3.0: Goals 0.3+ is an optional panel-only source. Leave it disconnected. Verify with synthetic fixtures that missing data is not success, pause stops checks, only status and deadline information appear and no Goals signal enters background claims or alerts. No new delivery permission is needed.

0.4.0: leave **Delegated returns** off. Use **Source defaults → Delegated returns** with Pi Telegram 0.25.2+; **Sources & alerts → Connect returns** is for older bridges without account defaults. Explain private count-only alerts, one pending watch and the last recorded issue, the 15-minute threshold and no retry. Requires explicitly enabled Pi Telegram 0.24.0+ follow-ups and alerts on the same pairing. Use synthetic checkpoints to check the time boundary, dismissal, pause, unavailability and revocation. No real messages or grants.

0.7.0: **Source defaults** supports Tasks and Goals without Telegram. Verify Global → workspace ancestors → This chat per source with synthetic private chats, including a moved chat, Inherit things off, stale writes and a never-enabled chat. With verified Telegram 0.25.2+ alerts, **Telegram account** follows Global and precedes workspace rules; **This bot** wins last. **Delegated returns** uses only these two levels. Its **Telegram account** selector starts at **Not set** and cannot return there after **On** or **Off**. **This bot** also allows **Inherit**. Check existing opt-outs, changed pairing, no retroactive returns and revocation before claim. Never infer defaults, confirm changes or grant alerts for the owner. Before downgrading have the owner disable inherited sources and alerts: older versions cannot enforce the new scope rules.

**0.7.7 · Local access.** In isolated owner fixtures only, check **Settings → Proactive access → Disable here** for a chat or bot session and a project. Verify the shortcut, command, pane and server are unavailable there and below, not in sibling projects. Restore via **Disabled here → Enable** at the same place. Verify maintenance skips the excluded project and its future chats without changing follow-ups, pause or alert choices. Never widen permissions or change live switches for testing.
