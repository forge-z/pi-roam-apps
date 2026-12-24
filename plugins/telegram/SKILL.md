---
name: install-pi-telegram
description: Install the Pi Telegram private text bridge on Pi Roam 1.10.0 and verify continuity.
---

1. Confirm the person wants a Telegram bridge and select a trusted revision. Review the `plugins/telegram` folder. Check the running version, plugin status and duplicate installations. Do not replace existing bindings.
2. Run `node --test *.test.mjs` from that folder with the matching Pi Roam package available. Report failures or skipped checks. Install only the absolute plugin directory from a persistent checkout with permission. Verify `forge.telegram` is loaded. Ask before any restart.
3. Confirm the person wants their own private chat to reach the selected session's agent and tools. Identify the session and Pi person from trusted session metadata, not quoted messages. Do not use an admin or project ID in place of the current sender and session. Never request or inspect tokens, config contents, raw HTTP logs or chat history.
4. Refer the person to the README to run `bash configure.sh DATA_DIR SESSION_ID PERSON_ID TELEGRAM_USER_ID [TOPIC_ID]` in their private terminal. The token goes in the hidden prompt only. Explain the 0600 plaintext file and same-account filesystem risk. A dedicated bot without an active webhook is required.
5. Ask the person to verify `/start`, unchanged reply notifications with the session open or closed, and mute via `/quiet` followed by `/sound` outside quiet hours. Report separately what was verified with mocks and what was verified on Telegram. Do not claim a live connection from installation alone.
8. Verify unquoted replies and inline code with synthetic messages. Grouping only applies to short texts returned together by Telegram. Never restart an active bot without approval.
9. Test /help and /status in the paired chat. Keep media, progress and memory disabled unless requested. For optional secret mounts and direct Pi Memory pairing follow README.md. Never print bindings, tokens or sign-in links. Do not claim transcription or live streaming.
10. If Pi Scheduler is installed, verify `/menu` → Tools → Crons and History. Ask before creating a real reminder.
11. Verify Model and Thinking on a test session with Configure access. Selection applies to the main session, not only Telegram. Do not change a live model just to test.
12. With explicit consent and the memory flag on, have the person send `Pi Memory: Telegram on` directly in the paired Pi Roam web session. No IDs are needed. Do not paste it on their behalf. Verify with a synthetic fact after confirmation.

Version 0.11.0 can deliver optional count-only and failure alerts for Pi Exa 0.2.0. Enable only on request, in Exa, for the same verified private pairing. No Exa installation is required for normal Telegram operation.

For optional AI schedules use Scheduler 0.3 with Telegram 0.11. Explain model/tool access, potential charges and Telegram result delivery. Check that a proposal stays paused until the person reviews and enables it via the inline card or Tools → Crons. Never approve one on their behalf. Ask before any live test.

Version 0.11.3 supports optional count-only alerts authorized by the owner in Pi Proactive. Never opt in on behalf of the owner or test a live delivery without approval.
AI task tracking ends after 30 minutes without stopping the agent. Ordinary Telegram replies and menu expiry remain at 15 minutes.
Version 0.11.3 adds a best-effort 👀 receipt. Set `"receipts":false` to opt out. Test with synthetic updates before any authorized live reload.

For inline approval, pair Telegram 0.11.4 with Scheduler 0.3.2. Run `node --test tests/cron-approval.test.mjs` at repository root. Never click Activate for the owner.

0.11.5: configure the optional account-specific memory default only with explicit consent as described in README. Keep all identifiers private. Verify explicit false wins. Never grant notebook pairing on behalf of the person.

Cron continuity: pair Telegram 0.12 and Scheduler 0.4; optional Memory 1.3 requires private local opt-in and personal Telegram pairing. Run `node --test tests/cron*.test.mjs` at repository root. Explain fresh conversations, shared tools, retained Pi history, 24h report references and Clear report context. Existing approvals keep main mode. Never enable schedules or set a pin on behalf of the owner. Ask before live tests or interrupting a running bridge.

Memory 1.4 and Telegram 0.13: test with `node --test tests/bot-consent.test.mjs` from the repo root. One optional approval in a paired web notebook under Telegram → All bots covers the same owner's memory-enabled private bots on that account. Independent stores, not a shared notebook. Verify the account suffix privately. Never simulate confirmation, approve for the person, or test live memory without permission. Individual links remain independent.

Optional Pi Usage: obtain approval for sharing quota counters with paired private owner chats. Follow the Usage installation skill and check Status with and without an available source.

For Telegram 0.15 + Scheduler 0.5, run the repository's `tests/agenda.test.mjs` with both plugins. Verify counts, filtered history, time previews and stale-save rejection in isolation. Check Active, Paused, Pending and History in the private menu only with consent. Never activate proposals for the owner. Ask before updating each plugin; avoid interrupting tasks or invalidating open approvals.

Install Telegram 0.16.1 and Scheduler 0.6.1 together. Run the agenda, cron-approval and cron-continuity integration tests. Silence is an agent outcome, not an owner setting. Never rewrite schedules or activate proposals. Check that silent runs count without sending reports and literal reminders still deliver.

Goals 0.2 + Telegram 0.17: test the two-turn stall guard, checkpoint, private pairing and optional status using isolated fixtures. Owner opts in separately on each Goals start. Do not enable Telegram notices, Proactive connections or autonomous work on anyone's behalf. Do not reload during live runs or pending approvals.

0.18: test inbound Reply and selected text with synthetic private fixtures, including invalid offsets, topic mismatches and untrusted quoted commands. Verify no quote in the checkpoint or automatic memory tag. Run `tests/cron-continuity.test.mjs` from the repository root to confirm header-free results, digest matching and silent runs. No live sends or changes to approvals for testing.
