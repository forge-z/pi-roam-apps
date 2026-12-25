---
name: install-pi-backups
description: Install Pi Backups 0.1.0 file readiness in Pi Roam 1.10.0 without exporting data or enabling backups.
---

1. Verify a trusted checkout, Linux and Node 26 with SQLite deserialize. Review README and both backup scopes. Run `node --test plugins/backups/*.test.mjs tests/backups.test.mjs tests/catalog.test.mjs`, TypeScript and `pi-roam plugin check plugins/backups --json` from the catalog.
2. Obtain approval for installation of the plugin directory. Verify `forge.backups` and ask the owner to check **This Pi → Pi Backups · Add-on files**. The row only reports file metadata, not backup coverage. Never enable native backups, restart, stop or restore Pi under this installation approval.
3. The recovery commands are for a human on a trusted offline machine only. Do not generate, collect or transmit keys, archives, paths, bot files or decrypted records. Do not run against live stores or resume schedules. Use only disposable synthetic fixtures in agent tests. Never publish recovery material.
