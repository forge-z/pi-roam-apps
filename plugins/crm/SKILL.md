---
name: install-pi-crm
description: Review and install the private manual Pi CRM session board.
---

# Install Pi CRM 0.1.2

1. Confirm Pi Roam 1.12.0, Node 26 and the native Coding and Transcript plugins. Review this directory at a trusted revision. Explain owner-only sessions, local storage, retention and plaintext downloads. No integrations or credentials are needed.
2. From the catalog root with matching dependencies, run `node --test plugins/crm/*.test.mjs`, `tsc --noEmit -p plugins/crm`, `pi-roam plugin check plugins/crm --json` and `node --test tests/catalog.test.mjs`. Stop on errors. Use only isolated synthetic fixtures.
3. Ask before installation, restart or access changes. If approved, install **only** `plugins/crm` through native plugin controls. Verify loaded status and errors. Do not change sharing or import any data.
4. Report isolated tests separately from live checks. With permission, verify **CRM** (under **Tools** with other participants) and **Open CRM** on desktop and phone in a disposable private session. Check the empty state, stage selector, stale-tab rejection and CSV preview with synthetic data only. Never export, delete or modify existing records for verification.

**0.1.1 · Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. Choose the initial tab. Each pipeline still belongs to one private session; no contacts move with the preference.

**0.1.2 · Local exclusion.** In a chat, bot session or project, choose **Settings → CRM access → Disable here**. This blocks use here and below, not elsewhere. Restore at the same place under **Disabled here → Enable**. Stored data is unchanged. Never change access for testing. Run the synthetic regression from the repository root: `node --test tests/exclude-panels.test.mjs`.
