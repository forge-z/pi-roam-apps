---
name: install-pi-stats
description: Review and install the private on-demand Pi Stats session dashboard.
---

# Install Pi Stats 0.1.0

1. Review the trusted revision, worker read scope and owner-only requirement. Confirm Pi Roam 1.12.0 and Node 26. No credentials, model provider setup, scheduled task or wider access are needed.
2. From the repository with matching dependencies, run `node --test plugins/stats/*.test.mjs`, `tsc --noEmit -p plugins/stats` and `pi-roam plugin check plugins/stats --json`. Stop on failure. These tests use synthetic data and an isolated server.
3. Ask before installation or restart. If approved, install only `plugins/stats/` with native plugin controls. Verify loaded state and report live checks separately. Never read real sessions or change sharing to test.
4. With approval, use a disposable owner-only session. Check **Stats** directly or under **Tools** on desktop and phone. Confirm the empty state, period controls and refresh. Explain the 250-entry limit, main conversation scope, cost sources and the difference between unavailable and zero. Close the pane before sharing. Disable or remove through native controls with approval; Stats has no history store to migrate.
