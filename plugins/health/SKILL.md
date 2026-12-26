---
name: install-pi-health
description: Install and verify Pi Health without enabling observation or probing services.
---

# Install Pi Health 0.1.0

1. Review `plugins/health` at a trusted revision. Verify Pi Roam 1.12.0, matching development dependencies and Node 26.15. In this directory run `node --test *.test.mjs`, `tsc --noEmit -p .` and `pi-roam plugin check . --json`. Stop on failure. The tests use synthetic data and a disposable local server.
2. Ask before installing, upgrading, reloading or restarting. Install only this plugin directory through native controls. Check loaded state and errors. No optional integrations, credentials, grants or background jobs are needed.
3. Verify **Health** on desktop and phone, directly or under **Tools** with other compatible shortcuts. Check **Open Health**. Leave observation off. Explain the top-level tool scope, 15-minute expiry, 200-entry scan limit and 30-transition in-memory history. Never start observation for the owner.
4. If the owner opts in in a synthetic, private session, verify initial unknown status and **Stop & clear**. Never trigger real failures or contact services to test the panel. Report isolated tests separately from live verification. Stop before sharing, disabling or removing the plugin. No diagnostic database to remove.
