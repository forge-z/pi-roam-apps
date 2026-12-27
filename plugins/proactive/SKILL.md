---
name: install-pi-proactive
description: Install private follow-ups without enabling sources or notices.
---

# Install Pi Proactive 0.6.0

1. Ask before installation, upgrades or any restart. Review `plugins/proactive` at a trusted revision. Verify Pi Roam 1.12.0 and Node 26.15 with Temporal and SQLite. Run `node --test *.test.mjs`, strict TypeScript and `pi-roam plugin check . --json` in this folder with matching dependencies. Stop on failure.
2. Install only this folder via native controls. Optional integrations are separate: Tasks 0.1.1+ for task signals, Scheduler 0.3.1+ for background checks, Telegram 0.11.1+ for count-only alerts. Ask before reloading the bridge. Check loaded state and errors. No agent tools are added.
3. In a private session, have the owner open Proactive on desktop and mobile. Explain storage, timing and scope. Leave it off. Never enable sources, authorize alerts or change pairing on the person's behalf. With consent the owner can try a synthetic deadline due in an hour, snooze and remove it. No real Telegram delivery test without separate approval.
4. To stop, the owner uses Pause or Disable & clear before sharing or deleting a session. Report isolated tests separately from live checks. Do not delete the database.
5. In 0.2 check review lead, tomorrow at 09:00 São Paulo and blocked/overdue ordering with synthetic data. The extra overdue alert requires a separate per-item choice, off by default. Never opt in for the owner. Verify late first claims coalesce and existing records keep their original behavior.

0.2.3 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. Done applies to manual follow-ups and Dismiss to Tasks signals. A rejected storage update is not a successful change.

Verify the 0.2.3 session shortcut on desktop and phone: direct when installed alone, under **Tools** with other participating plugins. Check collapse and reopen without granting access or starting any operation.

0.3.0: Goals 0.3+ is an optional panel-only source. Leave it disconnected. Verify with synthetic fixtures that missing data is not success, pause stops checks, only status and deadline information appear and no Goals signal enters background claims or alerts. No new delivery permission is needed.

0.4.0: leave **Connect returns** off. Explain private count-only alerts, one pending watch and the last recorded issue, the 15-minute threshold and no retry. Requires explicitly enabled Pi Telegram 0.24.0 follow-ups and alerts on the same pairing. Use synthetic checkpoints to check the time boundary, dismissal, pause, unavailability and revocation. No real messages or grants.

0.6.0: **Universal settings** requires Telegram 0.25.2+ and already verified private alerts. Existing settings stay unchanged until the owner chooses a universal value per source. Explain account scope, future eligible bots, **This bot → Off / On / Use default**, and the separate per-destination grant. Never infer a default from existing choices, confirm for the owner, or activate alerts during installation. Test with synthetic sessions: inheritance across reopen, overrides, stale panels, changed pairing, revocation before claim and no retroactive returns. The batch action is retired. Before downgrading, have the owner disconnect inherited sources and alerts; old releases cannot enforce policy changes.
