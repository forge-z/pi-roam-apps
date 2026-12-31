---
name: install-pi-github-tracker
description: Install and verify Pi GitHub Tracker 0.1.0 for manual public repository checks on Pi Roam 1.12.0.
---

1. Review `plugins/github-tracker` at a trusted revision, both manifests and the README. Confirm Pi Roam 1.12.0, Node 26.15 and the matching development tools. From this plugin directory run `node --test --test-concurrency=1 *.test.mjs`, `tsc --noEmit -p .` and `pi-roam plugin check . --json`. Stop on error. A warning about hyphens in tool names is expected; Tracker adds no agent tools. Tests use synthetic data, mocked HTTP and a disposable Pi.
2. Ask before installing this directory, applying changes or restarting Pi. Use native controls only. Check the loaded version and errors. Never request a token, sign in, grant permissions or configure integrations. Report offline checks separately from any live installation.
3. With approval in an isolated owner-only chat, check **+ → GitHub Tracker** and **Open GitHub Tracker**. Add a synthetic public-format name, reopen, verify isolation in a second chat, then remove it. Test **Clear list** and confirmation. Do not refresh during installation. Explain that only the owner should choose a public name and explicitly click **Refresh** to send that name to GitHub. No private repositories or automatic updates.
4. In isolated fixtures only, verify **Settings → GitHub Tracker access → Disable here** in a chat and project. The pane must no longer show names or results there or below. Verify restoration with **Disabled here → Enable**, without automatic requests. Do not change live sharing or permissions for testing. Clear saved names first if the owner wants them removed before uninstalling.
