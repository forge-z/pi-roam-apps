---
name: install-pi-skills
description: Install and verify the owner's private draft library, never the drafts themselves.
---

# Install Pi Skills 0.1.8

1. Ask before installation, upgrades, restarts or access changes. Review `plugins/skills` at a trusted revision. Check Pi Roam 1.12.0, Node 26.15 with SQLite, and matching dependencies. From this plugin directory run `node --test *.test.mjs`, `tsc --noEmit -p .` and `pi-roam plugin check . --json`. Stop on failure.
2. Install only this folder through native controls with approval. Check loaded state and errors. Never copy drafts into skill folders or change native skill settings. No agent tools or integrations are needed.
3. Ask the owner to check **Skills** in a private session on desktop and phone, directly or under **Tools**. Explain the owner-wide plaintext library and the difference from installed skills. With consent try synthetic requests “Review batch A” and “Review batch B”, test a match and non-match, save twice, compare and restore. Inspect the text preview; leave downloads to the owner. Check a shared session cannot load the library. Do not share a private session for this test.
4. The owner can remove the sample with **Remove draft**. Do not delete storage or inspect real drafts. Report isolated results separately from live verification.

**0.1.1 · Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. List drafts by most recent change or name. This does not copy, install or execute drafts.

**0.1.8 · Local exclusion.** In a chat, bot session or project, choose **Settings → Skills access → Disable here**. This blocks use here and below, not elsewhere. Restore at the same place under **Disabled here → Enable**. Stored data is unchanged. Never change access for testing. Run the synthetic regression from the repository root: `node --test tests/exclude-panels.test.mjs`.
