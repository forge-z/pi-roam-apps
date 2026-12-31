---
name: install-pi-usage
description: Install owner-only Pi Usage 0.2.0 with optional official CLI quota sources on Pi Roam 1.12.0.
---

1. Review the README, trusted revision, server account isolation and version. Run the plugin and repository usage tests. Ask before installing this directory, any CLI, changing settings, sharing counters with private owner Telegram chats or restarting Pi.
2. Verify release integrity of the native CLI separately. Never collect, copy or inspect credentials. The owner signs in directly. Confirm the selected plan and any Claude status line replacement. Only configure approved sources and private file modes as documented.
3. Check loaded state and errors. When authorized, verify the existing cost popup and Pi Telegram 0.30.0 **Status**. The popup checks quotas on opening and every minute while open. Telegram checks when you open **Status** or tap **Refresh**. Both share a two-minute Codex cache, including failures, and read the local Claude Code snapshot, which expires after 15 minutes. Compare with the official clients. Report simulated tests separately from live readings. Missing data is not zero usage.

**0.2.0 · Quota pace.** Use `node --test pace.test.mjs official.test.mjs source.test.mjs` here with synthetic fixtures. Check percentage left, percentage points/hour and the projected limit time or percentage used by reset. The web-only estimate assumes steady use in a fixed window from the existing sample time and explicit duration/reset. Confirm no estimate for missing timing, no extra CLI reads or history, and no change to Telegram Status. Do not sign in or enable sources for testing.

0.1.3 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. A pending sample is discarded if the source settings are removed during the read. This does not enable either client.

**0.1.3** · The Codex client reports the current plugin version.

**0.1.4 · Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. Show or hide quota details in the web cost popup. This never enables a CLI. Telegram Status is separate. In Telegram 0.26.1+, `"usage":false` skips the quota check. To hide quotas on all bots, review per-bot exceptions: an explicit `"usage":true` on a bot overrides the account default of `"usage":false`.

**0.1.9 · Disable here.** In a project or chat, use **Settings → Usage access → Disable here**. Restore with **Disabled here → Enable** at the same place. Blocks new web and Telegram Status reads (Telegram 0.26.1+). Does not change account sources. Verify only in isolation: `node --test tests/usage.test.mjs` at the repository root.
