---
name: install-pi-health
description: Install and verify Pi Health without enabling observation or probing services.
---

# Install Pi Health 0.3.0

1. Review `plugins/health` at a trusted revision. Verify Pi Roam 1.12.0, matching development dependencies and Node 26.15. In this directory run `node --test *.test.mjs`, `tsc --noEmit -p .` and `pi-roam plugin check . --json`. Stop on failure. The tests use synthetic data, a disposable local server, one real 30-second interval and isolated React rendering. Report tests separately from live verification.
2. Ask before installing, upgrading, reloading or restarting. Install only this plugin directory through native controls. Check loaded state and errors. No additional plugins, scheduled jobs, credentials or grants are needed.
3. Verify **Health** on desktop and phone, directly or under **Tools** with other compatible shortcuts. Check **Open Health**. Leave both modes off. Never enable observation for the owner or test by contacting services. Explain the five top-level tools, 200-entry scan limit, 15-minute expiry and 30-transition in-memory history. This does not verify integration uptime.
4. Only if the owner personally opts in in a synthetic owner-only session: **Start observing** is panel-only. **Start continuous monitoring** is separate and runs on the local server even after closing the browser (one per session, up to four sessions). Verify initial unknown signals, **Last checked** advancing after a check interval when reopened, and **Stop & clear** returning to off. No probes, AI or notifications. Check failures, loss of privacy and server restart clear continuous monitoring; it never resumes automatically. If disconnected, reconnect to verify the state. Have the owner stop before sharing, disabling or removing the plugin. No diagnostic database to remove.

**One-time resource check.** Tests use synthetic CPU, RAM and disk counters. Do not check real hardware on the owner’s behalf. In an isolated, owner-only fixture with both watches off, verify **Pi server → Check resources** shows only a timestamp and percentages, with **Unavailable** for missing counters. Check **Clear snapshot** and closing the panel. Neither opening Health, **Refresh** nor continuous monitoring should read hardware. Verify a shared or disabled session cannot request a snapshot, even through a held reference.

**Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. Show the latest 5, 10 or 30 transitions. This is a display limit only. It never starts a watch, changes retention or merges sessions.

**Local access.** In isolated owner fixtures only, check **Settings → Health access → Disable here** for a chat or bot session and a project. Verify the shortcut, command, pane and server are unavailable there and below, not in sibling projects. Restore via **Disabled here → Enable** at the same place. A continuous watch stops even if access is restored before the next poll. Never widen permissions or change live switches for testing.
