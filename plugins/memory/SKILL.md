---
name: install-forge-memory
description: Install and verify the Memory plugin from forge-z/pi-roam-apps on Pi Roam 1.12.0.
---

# Install Pi Memory

1. Confirm the person wants `forge.memory` installed. Check the running Pi Roam version and the plugin list. This release targets 1.12.0. Stop on an incompatible version or duplicate installation; do not overwrite existing sources or books.
2. Use a trusted checkout of `https://github.com/forge-z/pi-roam-apps.git` at a reviewed commit in a persistent folder on the Pi machine. Check `git rev-parse HEAD` and `git status --short`. Review `plugins/memory/` including the manifest, facets and tests before running anything. No credentials are needed for this public repository.
3. From `plugins/memory/`, run `node --test core.test.mjs` with Pi's supported Node version. If the matching Pi Roam package resolves locally, also run `node --test *.test.mjs`. Report any skipped tests. Stop on failure.
4. Request the necessary permissions. Install **only** the absolute `plugins/memory` folder using Pi Roam's plugin controls or `pi-roam plugin install /absolute/path/to/pi-roam-apps/plugins/memory`. Do not install the repo root, edit the Pi runtime, or add an MCP server. Keep the source folder in place. Check the plugin status and ask before any required restart.
5. Confirm `forge__memory__book` tools are available. Ask the person which scope to use. Default to a session, not Global. Reuse an existing book if requested. Explain that all readers see ordinary notes and their history, but not private decisions.
6. With permission, test in a new session-only book using synthetic data. Save `test.language` with `text: "Português"`, `source: "smoke test"`, `expected: ""`. Recall `portugues`, check the notebook page, correct using the returned revision, then recall again. Forget using the latest revision. Verify the note is gone and remove only the temporary book. Never test on existing notes.
7. Report plugin version, test outcomes and book scope. Leave automatic mode off unless explicitly requested. AI review costs extra and requires the user to opt in directly. Never simulate the command or write memory.ai yourself. See README.md for opt-in and privacy limits. To stop everywhere, disable the plugin through plugin controls. Do not delete books or storage without explicit approval.
8. For 0.7 smoke tests use a consenting test session with local capture enabled. Verify an episode and a two-step procedure via recall, try related: 1 and audit. Never merge without explicit confirmation. Never run recalled steps automatically.
9. Project recall requires a readable immediate parent project book. Check its home and audience before suggesting a link. Never elevate or share real notes for testing. Test with synthetic data only.
10. For 0.9 verify a synthetic note containing arquitetura matches arquitetrua with related: 1, but not in literal mode. Search needs no credentials or model.
11. Explain manual revision retention before installing 0.9.5. On synthetic notes test history and restore with current and previous revisions, then forget the key. Leave weekly review off without explicit consent.
12. On 1.0 verify the notebook view as reader and editor. Use synthetic data for JSON checks. Export is plaintext, manual keys and current text only. Keep model selection in direct session chat.
13. Optional Telegram integration needs the matching bridge flag and direct Pi Roam consent. Never set memory.telegram manually.
14. With permission in a synthetic session, try `Remember that the dashboard uses one chat.` twice. Verify one episode via recall, then ask `Where did we leave off?`. With a paired Telegram bot, `/memory` shows setup instructions only. For an individual link the person confirms directly in Pi Roam with `Pi Memory: Telegram on`. Verify the link result without displaying identifiers.
15. Dream is off per book. A human editor enables it directly in the notebook. Never opt in or merge on the person's behalf. With consent use synthetic manual notes to verify count-only reports, opt-out and unchanged data. Scheduler 0.3.1+ supplies local five-minute ticks; manual review works without it. No Telegram pairing, model, capture or weekly review required.

Cron continuity: use Telegram 0.26.4 and Scheduler 0.8.5 from the same revision; optional Memory 1.7.4 requires private local opt-in and personal Telegram pairing. Run `node --test tests/cron*.test.mjs` at repository root. Explain fresh conversations, shared tools, retained Pi history, 24h report references and Clear report context. Existing approvals keep main mode. Never enable schedules or set a pin on behalf of the owner. Ask before live tests or interrupting a running bridge.

Memory 1.7.4 and Telegram 0.26.4: test with `node --test tests/bot-consent.test.mjs` from the repo root. One optional approval in a paired web notebook under Telegram → All bots covers the same owner's memory-enabled private bots on that account. Independent stores, not a shared notebook. Verify the account suffix privately. Never simulate confirmation, approve for the person, or test live memory without permission. Individual links remain independent.

Memory 1.5: Dream shows live guided suggestions only in opted-in books. Explain local language and number heuristics, stale drafts, the two revision checks and permanent loss of the removed key and history. Only a person should confirm a web merge. Verify with synthetic conflicts and cancel first. No model, conversation scan or Telegram store access.

Memory 1.5.1: verify the English Notes, Dream, Telegram and Settings sections on mobile and desktop. Dream is per notebook, not a bot account switch. Telegram management requires owner access. Data controls and advanced settings are collapsed. Never change consent just to test the interface.

Memory 1.6: verify repeated personal episodes, distinct manual keys, escaped context limits and opposite-state/time-unit Dream hints with synthetic fixtures. No migration, permission changes or review activation required. Never resolve a possible conflict on behalf of the owner.

1.6.2 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. Optional AI review excludes Telegram memory consent commands and rechecks the notebook before model dispatch.

1.7.1: run `node --test *.test.mjs`, including synthetic native compaction, owner and sharing checks, and check TypeScript and the plugin as above on Pi Roam 1.12.0. No existing notes are migrated. With permission, have the owner use **Decisions** in a disposable private session notebook. Review a synthetic choice, rationale, alternatives and source; cancel first, then confirm, edit, restore, archive and erase. Verify no ordinary recall or export. Only if explicitly opted into local capture in this book alone, the owner can send `Pi Memory: decision KEY` directly in the private main chat to test request-only recall. Explain provider visibility, 24 slots, three prior versions and irreversible erasure. Never create decisions or enable capture on the owner's behalf.

**1.7.1** · Import preserves note order and accepts full escaped exports.

**1.7.2** · Run `node --test tests/scope-workspaces.test.mjs` from the repository root with synthetic data. Never relink a project book on someone's behalf. Only the person's direct command can establish the new project-bound pin; Global and unverified homes are excluded.

**1.7.4 · Local opt-out.** Install once. For a chat, bot session or project, use **Memory access → Disable here** in its settings. Show the same marker again to restore it. This hides notebooks here and suspends tools, capture, recall, AI review and Telegram defaults. Shared books remain available at their origin. No notes, decisions, links or consent settings are erased. Previous opt-ins can resume when restored; installation alone never enables capture. Do not change sharing, grants or content to disable a plugin locally. Run `node --test tests/exclude-content.test.mjs` from the repository root with synthetic fixtures.

On Pi Roam 1.12.0, **Inherit things** does not control the admin-protected **Memory access** setting. An admin must use **Disable here** to turn off the plugin. Content still follows its own inheritance and sharing rules.
