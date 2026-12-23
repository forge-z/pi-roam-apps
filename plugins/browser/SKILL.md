---
name: install-forge-browser
description: Check prerequisites and install the native shared browser in Pi Roam.
---

# Install Pi Browser

1. Review only `plugins/browser` at a trusted revision. Verify Pi Roam 1.10.0, a non-root runtime and sandboxed Chromium on the same machine. Never disable sandboxing. Ask before installing dependencies or changing runtime permissions.
2. Inside that folder with matching dependencies run `node --test *.test.mjs` and `pi-roam plugin check . --json`. With permission run `node check.mjs` as the Pi user. Stop on failure. This opens a blank tab, not an external site.
3. Ask before installing that folder, restarting or widening access. Confirm `forge.browser` loaded. Test owner-only live viewing and takeover on a public test page without secrets. Confirm the agent sees the same tab and cannot read during takeover. Report automated and live results separately.
4. Keep Logins disabled unless explicitly authorized. Review and install `forge.logins` 0.2 separately. Validate opt-in on a trusted synthetic HTTPS form, including wrong-origin refusal, manual submit, protected-tab closure and explicit handback. Never ask for real credentials.
