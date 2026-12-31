---
name: install-pi-clean-ui
description: Install or disable Pi Clean UI, a reversible web theme for Pi Roam.
---

# Pi Clean UI 0.2.0

1. Verify Pi Roam 1.12.0 with its built-in chrome and preferences. Review this folder at a trusted revision. Do not combine it with another active theme.
2. In a disposable profile with matching development dependencies, run `node --test *.test.mjs`, `tsc --noEmit` and `pi-roam plugin check . --json` here. The hyphen in `forge.clean-ui` may trigger a naming advisory; this plugin exposes no agent tools.
3. Ask before installing. Install this folder only, never the repository root. Do not restart Pi or change anyone's settings without permission.
4. Verify `forge.clean-ui` is loaded. In a test workspace compare Light, Dark and System, tab selection, text zoom, focus and chat scrolling. Check the phone keyboard, attachments, Send and Stop, and any installed microphone, questions, progress, browser picks and speed display. Do not send messages or use paid tools to check styling.
5. In the disposable profile under **Chat & project defaults**, verify **Pi Clean UI · accent → Classic** with **contrast → Standard** still uses light orange `#FF8800` and dark purple `#6F5F96`. Try Blue, Teal and Rose with High contrast. Check separate project and chat exceptions, **Inherit** and forced colors. **Pi Clean UI · appearance → Native** must remove all theme styles without clearing those preferences.
6. Verify **Clean UI access → Disable here** and **Disabled here → Enable**. For a complete rollback disable Pi Clean UI under Plugins. Report actual device checks separately from automated tests.
