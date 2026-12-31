---
name: install-pi-stats
description: Review and install the private on-demand Pi Stats session dashboard.
---

# Install Pi Stats 0.3.0

1. Review the trusted revision, worker read scope and owner-only requirement. Confirm Pi Roam 1.12.0 and Node 26. No credentials, model provider setup, scheduled task or wider access are needed.
2. From the repository with matching dependencies, run `node --test plugins/stats/*.test.mjs`, `tsc --noEmit -p plugins/stats` and `pi-roam plugin check plugins/stats --json`. Stop on failure. These tests use synthetic data and an isolated server.
3. Ask before installation or restart. If approved, install only `plugins/stats/` with native plugin controls. Verify loaded state and report live checks separately. Never read real sessions or change sharing to test.
4. With approval, use a disposable owner-only session. Check **Stats** directly or under **Tools** on desktop and phone. Confirm the empty state, 24-hour/250-entry default, 30/90-day filters, entry limits (250, 2,500 or 10,000), refresh and cancellation. Explain that older entries may be missing on a partial scan, even at the maximum. Check main-only scope, per-model latency and cost sources, and the difference between unavailable and zero. Close the pane before sharing. Disable or remove through native controls with approval; Stats has no history store to migrate.

**0.3.0 · Prompt cache.** Verify with synthetic consecutive requests across a page boundary. Check prompt-only weighted read share, coverage, per-model drops and no comparison across a missing or switched request. Possible repeat assumes an unchanged prefix. The prorated catalog USD estimate is not a new charge or proven waste. Absent pricing or comparisons must not be reported as zero.

**0.2.1 · Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. Choose the initial period and entry limit independently. Reading still requires a click and uses only the current main conversation.

**0.2.8 · Local exclusion.** In a chat, bot session or project, choose **Settings → Stats access → Disable here**. This blocks use here and below, not elsewhere. Restore at the same place under **Disabled here → Enable**. Stored data is unchanged. Never change access for testing. Run the synthetic regression from the repository root: `node --test tests/exclude-panels.test.mjs`.
