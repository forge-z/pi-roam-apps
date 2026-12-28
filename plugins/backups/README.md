# Pi Backups

[Português](README.pt-BR.md) · 0.3.1 · Pi Roam 1.12.0 · Linux, Node 26.15.1 with `node:sqlite` deserialize.

**A supplement, not a whole-Pi backup.** The native `pi.backup` handles server and session stores. These add-ons also use separate files. Install this directory through Pi's plugin controls for **This Pi → Pi Backups · Add-on files → Check files**. Only the owner can check the four file states. **Present** means basic size, permission and SQLite sidecar checks passed, not that a file is backed up. No contents, paths, keys or export operations in the remote. No agent tools, timers, cloud or changes to native backup. The offline utility also works without installing the panel.

## Scope

- Requires all three: `forge-scheduler/agenda.sqlite`, `forge-proactive/review.sqlite`, `forge-telegram/bots.json` under the server directory. Includes available numeric Telegram state journals and `memory-default.json`. They can contain bot tokens, prompts, permission-related settings and message offsets. Treat the files as secrets.
- **Pi Skills is optional.** If present, `forge-skills/library.sqlite` is included automatically, with the entire private draft library and revision history. This does not copy installed skills. A missing library is omitted; unsafe files, failed validation, differences between reads or even an orphan SQLite sidecar block packing.
- Excludes Pi stores, Vault, environment and external secrets, inboxes, attachments, code, unrelated files and external settings. Keep independent recovery plans for these and the native Vault recovery key. A reference to an external secret is not the secret. Never assume native backup is enabled or offers historical snapshots.
- Limits: 32 MiB per database, 64 KiB per JSON, 64 journals, 96 MiB archive including encoding overhead (the individual maxima may not fit together). Whole files in memory; allow ample RAM. No WAL, SQLite sidecars, pending Telegram turn, linked inputs or overwriting. Use trusted, owner-controlled directories and no concurrent writers. No protection from a compromised OS or another process under your account.

## Human-operated offline drill

Use a clean shutdown or a consistent offline copy taken while stopped. The command **cannot prove Pi is stopped**. Never delete sidecars to force a copy. Wait for active work and deliveries to settle first. Use private local storage, no shared terminals or synced staging. Create private directories (0700), with key storage on separate protected media. From this plugin directory, substitute your own paths; `SERVER` names the offline server directory, not the Pi data root. Keep `KEY_FILE` and `NEW_ARCHIVE` outside `SERVER`: `pack-stopped` rejects paths inside the source directory. File and staging destinations must not exist. Use canonical paths without symlinks. Never paste keys into chat or arguments.

```sh
node offline.mjs keygen KEY_FILE
node offline.mjs pack-stopped SERVER KEY_FILE NEW_ARCHIVE
node offline.mjs verify NEW_ARCHIVE KEY_FILE
node offline.mjs extract NEW_ARCHIVE KEY_FILE NEW_STAGE
```

**Check the Skills line** after `pack-stopped`, `verify` and `extract`. **NOT included** means there are no drafts to recover from that archive. If you expected them, check the stopped source before relying on this copy. This kit still reads earlier archives; they contain no Skills library. Use this version or newer to read copies containing Skills.

Generate the key once. Keep a secure spare separately; losing it makes recovery impossible. AES-256-GCM uses a random 256-bit key and fresh 96-bit nonce per archive. Packing compares two reads, then authenticates the written archive. Verify before and after transfer. Verification checks authenticity and expected paths. It checks tables and runs SQLite `quick_check` for Scheduler and Proactive. For Skills it runs `integrity_check` and checks draft columns and nonempty JSON revision lists. It also checks basic Telegram JSON shape. This does **not** establish business correctness, freshness or complete credentials. Failures may leave partial files on interruption; isolate them and start with new destinations. Use only trusted archives.

Extraction writes plaintext only into a new private directory (0700, files 0600). No in-place restore, installation or execution of drafts. Rehearse in isolation with outbound traffic blocked. Match the Pi snapshot, owner identities and plugin versions. Check drafts and history privately; the library can bring back deleted content.

**Keep Scheduler and Telegram stopped during recovery.** An older agenda can reinstate revoked approvals and roll back event cursors. Never copy it into a running service. Before any manual migration, reconcile pending work, schedules, remaining runs, cursors, Telegram offsets and token validity. Require fresh owner review of authorizations before resuming; otherwise work or deliveries could repeat. Never run two pollers with the same token. Keep the original safe; remove plaintext staging securely when finished. Native restore is separate, to a new supervised Pi; see `pi.backup` documentation.

**0.2.1** · Offline checks now reject incomplete Skills revision records. Existing archives without Skills remain supported.

**0.3.0** · The offline kit accepts the original Telegram array and Telegram 0.26.0's optional `{bots, defaults}` format. It preserves the file byte for byte without resolving credentials or applying preferences. Use this kit or newer to read archives with that format. Review account defaults and individual exceptions before resuming: defaults also affect future matching bots.
