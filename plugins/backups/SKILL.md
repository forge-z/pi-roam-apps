---
name: install-pi-backups
description: Install Pi Backups 0.3.1 file readiness in Pi Roam 1.12.0 without exporting data or enabling backups.
---

1. Verify a trusted checkout, Linux and Node 26 with SQLite deserialize. Review README and both backup scopes. Run `node --test plugins/backups/*.test.mjs tests/backups.test.mjs tests/catalog.test.mjs`, TypeScript and `pi-roam plugin check plugins/backups --json` from the catalog.
2. Obtain approval for installation of the plugin directory. Verify `forge.backups` and ask the owner to check **This Pi → Pi Backups · Add-on files**. The row reports four file states, not backup coverage. Pi Skills is optional. The offline kit includes private drafts and history when present and reports **NOT included** for a missing library or a pre-Skills archive. Never enable native backups, restart, stop or restore Pi under this installation approval.
3. The recovery commands are for a human on a trusted offline machine only. Remind the owner to keep `KEY_FILE` and `NEW_ARCHIVE` outside `SERVER`: `pack-stopped` rejects paths inside the source directory. Do not generate, collect or transmit keys, archives, paths, bot files or decrypted records. Do not run against live stores or resume schedules. Old Scheduler copies can restore revoked approvals and stale event cursors: require offline isolation and fresh owner review before any resumption. Use only disposable synthetic fixtures in agent tests. Never publish recovery material.

**0.2.1** · Offline checks now reject incomplete Skills revision records. Existing archives without Skills remain supported.

**0.3.0** · Verify both the legacy array and Telegram 0.26.0's optional `{bots, defaults}` format with synthetic `kit.test.mjs` fixtures. This kit or newer is needed for archives with defaults. It does not apply preferences or resolve secrets. Remind the owner to check account defaults and per-bot exceptions privately before any resumption.
