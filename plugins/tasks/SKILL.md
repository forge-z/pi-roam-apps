---
name: install-pi-tasks
description: Install and check the session checklist on Pi Roam 1.12.0.
---

1. Confirm the person wants Tasks. Review only `plugins/tasks` at a trusted revision and check for an existing `forge.tasks`. Explain that session agents share a checklist, its readers can see it and tracking controls do not interrupt work.
2. With matching Pi Roam 1.12.0 and its Node runtime, run `node --test *.test.mjs` and `pi-roam plugin check . --json` inside the folder. Stop on failure.
3. Ask before installation or restart. Install only this plugin directory. Verify loaded state and errors. With permission, use a new test session to track two synthetic steps. Check the count below the composer, advance once, check the note and ask for progress. Never replace a real task to test. Report isolated and live results separately.

For 0.1.1 verify the optional Proactive read adapter with synthetic tasks. Do not turn on tracking or alerts.

For 0.1.2 also test the read-only Goals integration in the repository checkout. Do not install Goals or start any autonomous work without separate owner approval.

0.1.4 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. When several local boards make the source ambiguous, Proactive treats Tasks as unavailable rather than clearing a previous dismissal.
