# Pi Backups

[Português](README.pt-BR.md) · 0.1.1 · Pi Roam 1.12.0 · Linux, Node 26.15.1 with `node:sqlite` deserialize.

**A supplement, not a whole-Pi backup.** The native `pi.backup` handles server and session stores. These add-ons also use separate files. Install this directory through Pi's plugin controls for **This Pi → Pi Backups · Add-on files → Check files**. Only the owner can check the three primary files' presence, size and permissions. No contents, paths, keys or export operations in the remote. No agent tools, timers, cloud or changes to native backup. The offline utility also works without installing the panel.

## Scope

- Requires all three: `forge-scheduler/agenda.sqlite`, `forge-proactive/review.sqlite`, `forge-telegram/bots.json` under the server directory. Includes available numeric Telegram state journals and `memory-default.json`. They can contain bot tokens, prompts, permission-related settings and message offsets. Treat the files as secrets.
- Excludes Pi stores, Vault, environment and external secrets, inboxes, attachments, code, unrelated files and external settings. Keep independent recovery plans for these and the native Vault recovery key. A reference to an external secret is not the secret. Never assume native backup is enabled or offers historical snapshots.
- Limits: 32 MiB per database, 64 KiB per JSON, 64 journals, 96 MiB archive. Whole files in memory; allow ample RAM. No WAL, SQLite sidecars, pending Telegram turn, linked inputs or overwriting. Use trusted, owner-controlled directories and no concurrent writers. No protection from a compromised OS or another process under your account.

## Human-operated offline drill

Use a clean shutdown or a consistent offline copy taken while stopped. The command **cannot prove Pi is stopped**. Never delete sidecars to force a copy. Wait for active work and deliveries to settle first. Use private local storage, no shared terminals or synced staging. Create private directories (0700), with key storage on separate protected media. From this plugin directory, substitute your own paths; `SERVER` names the offline server directory, not the Pi data root. File and staging destinations must not exist. Use canonical paths without symlinks. Never paste keys into chat or arguments.

```sh
node offline.mjs keygen KEY_FILE
node offline.mjs pack-stopped SERVER KEY_FILE NEW_ARCHIVE
node offline.mjs verify NEW_ARCHIVE KEY_FILE
node offline.mjs extract NEW_ARCHIVE KEY_FILE NEW_STAGE
```

Generate the key once. Keep a secure spare separately; losing it makes recovery impossible. AES-256-GCM uses a random 256-bit key and fresh 96-bit nonce per archive. Packing compares two reads, then authenticates the written archive. Verify before and after transfer. Verification checks authenticity, expected paths, SQLite quick checks, table presence and basic JSON shape, **not** business correctness, freshness or complete credentials. Failures may leave partial files on interruption; isolate them and start with new destinations. Use only trusted archives.

Extraction writes plaintext into a new private directory only. No in-place restore. Rehearse in isolation with outbound traffic blocked. Match the Pi snapshot, identities and plugin versions. Inspect outstanding tasks, approvals, revoked access, schedules, Telegram offsets, token validity and duplicate delivery risk before any manual migration. Never run two pollers with the same token. Keep the original safe; remove plaintext staging securely when finished. Native restore is separate, to a new supervised Pi; see `pi.backup` documentation.
