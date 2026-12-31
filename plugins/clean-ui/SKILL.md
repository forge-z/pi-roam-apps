---
name: install-pi-clean-ui
description: Install or disable Pi Clean UI, a reversible web theme for Pi Roam.
---

# Pi Clean UI 0.1.0

1. Verify Pi Roam 1.12.0 with its built-in chrome and preferences. Review this folder at a trusted revision. Do not combine it with another active theme.
2. In a disposable profile with matching development dependencies, run `node --test *.test.mjs`, `tsc --noEmit` and `pi-roam plugin check . --json` here. The hyphen in `forge.clean-ui` may trigger a naming advisory; this plugin exposes no agent tools.
3. Ask before installing. Install this folder only, never the repository root. Do not restart Pi or change anyone's settings without permission.
4. Verify `forge.clean-ui` is loaded. In a test workspace compare Light, Dark and System, tab selection, text zoom, focus and chat scrolling. Check the phone keyboard, attachments, Send and Stop, and any installed microphone, questions, progress, browser picks and speed display. Do not send messages or use paid tools to check styling.
5. Check **Chat & project defaults → Pi Clean UI · appearance → Native**, a project exception and **Inherit**. Verify **Clean UI access → Disable here** and **Disabled here → Enable**. For a complete rollback disable Pi Clean UI under Plugins. Report actual device checks separately from automated tests.
