---
name: install-pi-tasks
description: Install and check the session checklist on Pi Roam 1.12.0.
---

1. Confirm the person wants Tasks. Review only `plugins/tasks` at a trusted revision and check for an existing `forge.tasks`. Explain that session agents share a checklist, its readers can see it and tracking controls do not interrupt work.
2. With matching Pi Roam 1.12.0 and its Node runtime, run `node --test *.test.mjs` and `pi-roam plugin check . --json` inside the folder. Stop on failure.
3. Ask before installation or restart. Install only this plugin directory. Verify loaded state and errors. With permission, use a new test session to track two synthetic steps. Check the count below the composer, advance once, check the note and ask for progress. Never replace a real task to test. Report isolated and live results separately.

For 0.1.1 verify the optional Proactive read adapter with synthetic tasks. Do not turn on tracking or alerts.

For 0.1.2 also test the read-only Goals integration in the repository checkout. Do not install Goals or start any autonomous work without separate owner approval.

0.1.5 verification: also run the TypeScript check here and `node --test tests/scope-workspaces.test.mjs` from the repository root. In existing and new project chats, Proactive and Goals should ignore inherited boards and read only the session’s own board. Multiple local boards still make Tasks unavailable to Proactive.

**0.1.5 · Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. Show or hide the progress card. This leaves the local checklist, agent tools and approved work untouched.
