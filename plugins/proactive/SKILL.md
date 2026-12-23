# Install Pi Proactive 0.1.0

1. Ask before installation, upgrades or any restart. Review `plugins/proactive` at a trusted revision. Verify Pi Roam 1.10.0 and Node 26.15 with Temporal and SQLite. Run `node --test *.test.mjs`, strict TypeScript and `pi-roam plugin check . --json` in this folder with matching dependencies. Stop on failure.
2. Install only this folder via native controls. Optional integrations are separate: Tasks 0.1.1+ for task signals, Scheduler 0.3.1+ for background checks, Telegram 0.11.1+ for count-only alerts. Ask before reloading the bridge. Check loaded state and errors. No agent tools are added.
3. In a private session, have the owner open Proactive on desktop and mobile. Explain storage, timing and scope. Leave it off. Never enable sources, authorize alerts or change pairing on the person's behalf. With consent the owner can try a synthetic deadline due in an hour, snooze and remove it. No real Telegram delivery test without separate approval.
4. To stop, the owner uses Pause or Disable & clear before sharing or deleting a session. Report isolated tests separately from live checks. Do not delete the database.
