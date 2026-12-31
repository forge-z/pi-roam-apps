---
name: install-pi-tasks
description: Install and check Tasks 0.2.0, the session checklist and Kanban board for Pi Roam 1.12.0.
---

1. Confirm the person wants Tasks. Review only `plugins/tasks` at a trusted revision and check for an existing `forge.tasks`. Explain that session agents share a checklist, its readers can see it and tracking controls do not interrupt work.
2. With matching Pi Roam 1.12.0 and its Node runtime, run `node --test *.test.mjs` and `pi-roam plugin check . --json` inside the folder. Stop on failure.
3. Ask before installation or restart. Install only this plugin directory. Verify loaded state and errors. With permission, use a new test session to track two synthetic steps. Check the count below the composer, advance once, check the note and ask for progress. Never replace a real task to test. Report isolated and live results separately.

**0.2.0 · Kanban verification (Pi Roam 1.12.0).** Run `tsc --noEmit` and `node --test --test-concurrency=1 *.test.mjs` in this folder. In an isolated session with three synthetic steps, expand the progress card → **Open Kanban**. As an editor, drag the third card to **In progress**, move a different card to **Done** by keyboard and return it to **To do** by touch. Confirm the default **Checklist** and the progress card show the same order and count. A move updates tracking only, never dispatches work, and skips one revision so Goals cannot mistake it for agent progress. Do not enable Goals to test this. Verify that readers have no move controls, paused or blocked tasks require explicit **Resume tracking**, stale writes fail, and **Tasks access → Disable here** hides the board and prevents writes. Restore access and verify the steps remain. Do not change live permissions or interrupt approved work for testing.

For 0.1.1 verify the optional Proactive read adapter with synthetic tasks. Do not turn on tracking or alerts.

For 0.1.2 also test the read-only Goals integration in the repository checkout. Do not install Goals or start any autonomous work without separate owner approval.

0.1.5 verification: also run the TypeScript check here and `node --test tests/scope-workspaces.test.mjs` from the repository root. In existing and new project chats, Proactive and Goals should ignore inherited boards and read only the session’s own board. Multiple local boards still make Tasks unavailable to Proactive.

**0.1.5 · Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. Show or hide the progress card. This leaves the local checklist, agent tools and approved work untouched.

**0.1.9 · Local opt-out.** Install once. For a chat, bot session or project, use **Tasks access → Disable here** in its settings. Show the same marker again to restore it. This hides the progress card and checklist, removes the agent tool and prompt reminder, and stops sharing the checklist with Goals and Proactive. It does not stop work or erase the board. Do not change sharing, grants or content to disable a plugin locally. Run `node --test tests/exclude-content.test.mjs` from the repository root with synthetic fixtures.

On Pi Roam 1.12.0, **Inherit things** does not control the admin-protected **Tasks access** setting. An admin must use **Disable here** to turn off the plugin. Content still follows its own inheritance and sharing rules.
