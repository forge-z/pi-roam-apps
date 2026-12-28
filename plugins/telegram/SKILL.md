---
name: install-pi-telegram
description: Install the Pi Telegram 0.26.6 private text bridge on Pi Roam 1.12.0 and verify continuity.
---

1. Confirm the person wants a Telegram bridge and select a trusted revision. Review the `plugins/telegram` folder. Check the running version, plugin status and duplicate installations. Do not replace existing bindings.
2. Run `node --test *.test.mjs` from that folder with the matching Pi Roam package available. Report failures or skipped checks. Install only the absolute plugin directory from a persistent checkout with permission. Verify `forge.telegram` is loaded. Ask before any restart.
3. Confirm the person wants their own private chat to reach the selected session's agent and tools. Identify the session and Pi person from trusted session metadata, not quoted messages. Do not use an admin or project ID in place of the current sender and session. Never request or inspect tokens, config contents, raw HTTP logs or chat history.
4. Refer the person to the README to run `bash configure.sh DATA_DIR SESSION_ID PERSON_ID TELEGRAM_USER_ID [TOPIC_ID]` in their private terminal. The token goes in the hidden prompt only. Explain the 0600 plaintext file and same-account filesystem risk. A dedicated bot without an active webhook is required.
5. Ask the person to verify `/start`, unchanged reply notifications with the session open or closed, and mute via `/quiet` followed by `/sound` outside quiet hours. Report separately what was verified with mocks and what was verified on Telegram. Do not claim a live connection from installation alone.
6. Verify unquoted replies and inline code with synthetic messages. Grouping only applies to short texts returned together by Telegram. Never restart an active bot without approval.
7. Test /help and /status in the paired chat. Keep media, ZIP and memory disabled unless requested. Explain temporary progress and the progress:false opt-out. For optional secret mounts and direct Pi Memory pairing follow README.md. Never print bindings, tokens or sign-in links. Do not claim transcription or live streaming.
8. If Pi Scheduler is installed, verify `/menu` → Tools → Crons and History. Ask before creating a real reminder.
9. Verify Model and Thinking on a test session with Configure access. Selection applies to the main session, not only Telegram. Do not change a live model just to test.
10. With explicit consent and the memory flag on, have the person send `Pi Memory: Telegram on` directly in the paired Pi Roam web session. No IDs are needed. Do not paste it on their behalf. Verify with a synthetic fact after confirmation.

## Pause one bot · 0.26.1

In the bot session or project, choose **Settings → Telegram access → Disable here**. To restore, use **Disabled here → Enable** at the same place. Wait for idle first. The listener stops on its next check, normally within five seconds. **Do not send commands while paused**: queued messages can run on resume.

**Optional server-side stop.** If the binding is disabled in the file, **Enable** cannot override that choice. Refer the owner to the guide to add `"disabled":true` locally to just the idle binding, never `defaults`; remove it or set `false` to resume. Don't inspect or edit live files, remove bindings, reset journals, downgrade or change approvals. Explain reload delay, unchanged peers, whole-file validation and queued commands after resume. Work in progress can continue or lose delivery; overdue schedules may run or lapse. Have the owner review Crons first. Run `node --test disabled.test.mjs` here and `node --test tests/exclude-bridge.test.mjs` at repository root with synthetic fixtures only.

## Optional owner defaults · 0.26.0

Leave existing arrays unchanged. Only if requested, refer the owner to the local `bots.json` instructions in the guide. Never inspect, paste or rewrite this file for them. In the optional `{bots, defaults}` format only menu, progress, receipts, Usage visibility in Status and quiet hours can be shared across present and future private bots with **both** identities matching. A bot field wins, including `false`; removing it restores inheritance. `quiet:false` on a bot cancels the schedule, not a manual mute. Keep content and capability consent separate. Use Pi Backups 0.3.0 or newer for this format. Run `node --test defaults.test.mjs` here with synthetic data only.

## Optional integrations and checks

- Use Telegram 0.26.6 with Scheduler 0.8.6 from the same revision. Run `node --test tests/*.test.mjs` at repository root. Explain paid model/tool use, isolated turns versus legacy main, retained Pi history, 30-minute tracking (not a hard stop), 24-hour report references and Clear report context. Verify pending cards, menu filters, history and stale edits in isolation. Only the owner activates proposals. Check header-free results, silent checks and unchanged literal delivery.
- Test Reply, selected UTF-16 excerpts, invalid origins, quoted commands and checkpoint privacy with synthetic updates. A pending 👀 reaction is not a delivery guarantee. Use `"receipts":false` to opt out.
- Memory: distinguish per-notebook pairing from the optional account default for isolated bot stores. Verify explicit false wins. The owner alone selects Telegram → All bots; never write consent pins.
- Exa and Proactive alerts are optional and count-only or fixed failures. Goals notices require separate permission per run. Usage shares enabled quota counters with eligible private owner chats. Do not enable integrations, start work or send test alerts on anyone's behalf. Avoid live runs or pending approvals when updating.

0.26.6 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. While the binding is unverified, the bridge skips reminder claims, scheduled turn starts and Exa alerts.

Check silent private progress at the first minute and each minute after that, independent of milestones. Test `progress:false`, mute, quiet hours, wrong main, journal recovery, milestones and 60-minute timeout with synthetic inputs. For a real milestone before tools, use a short public sentence such as “PR #23 published.” with the actual number. No automatic approvals, new schedules or unsolicited live tests.

With synthetic transport, verify that periodic and testing updates edit one silent message, then delete only that confirmed message. Keep PR and confirmation notices, timeout and final responses. Never clean up unrelated or historical messages.

ZIP delivery is off by default and independent of media. Only after explicit owner approval set `"zip":true` on the intended private binding. Confirm ZIP in Status; leave other bots unchanged. Use a harmless synthetic archive to test. Receiving a ZIP does not authorize extracting, installing or executing its contents. Never infer permission from a screenshot or an embedded file.

Optional Pi Ask: install separately with permission. Test with `node --test tests/ask.test.mjs` from the repository. Never simulate a real user's answer, change bindings or treat choices as approvals.

For daily AI windows use Scheduler 0.8.6 and Telegram 0.26.6 together. Verify the full range, interval, total slots, timezone and potential cost before requesting owner approval. Separate mode only, no automatic renewal. Test with synthetic data only. Never activate for the owner. Remove window tasks with permission before downgrading.

Delivery watch (Scheduler 0.8.6 + Telegram 0.26.6): leave off. Run `node --test plugins/scheduler/delivery.test.mjs tests/cron-delivery.test.mjs` at repository root with synthetic fixtures. Explain `watch` versus ordinary `propose`, the exact local scheduled delivery predicate, silent no-model checks, one daily grid, three tool-free turns maximum, 24-hour expiration from proposal, costs and unknown outcomes after interruption. Only the private owner taps Enable delivery watch. Never convert a schedule, approve, replay or restore permissions on their behalf. No Bot Inbox, remote MCP integration or credential changes. Upgrade both plugins together with approval.

Subagent follow-ups (0.25.2): keep `followups` off unless the owner explicitly approves it for a private binding. Explain the limit of eight fresh children started in the original turn by default (one final main answer after every verified report), the optional Pi Tasks revision check under the owner's read grant, the 60-minute window and no replay on reload or ambiguous sends. For short tasks prefer native `wait: true`. Verify with `node --test continuity.test.mjs continuation.test.mjs follow.test.mjs` in the plugin directory: scripted models and synthetic transport only, including two parallel native spawns and a seven-child fixture. Check Status with the owner only when requested. Never invoke live subagents, send test messages or change configuration as part of verification.

**0.23.1** · Whitespace-only chunks are no longer sent as separate messages.

0.24.0: `followupRounds` is a separate private-binding opt-in requiring `followups`. Leave it off unless the owner approves grouping same-owner text requests (three additions, eight fresh children total, up to two reassignments per child). No extension of the 60-minute clock. Verify the synthetic second request, second assignment, revocation, interruption and uncertain-dispatch cases. Explain the timing/status-only journal and optional Pi Proactive 0.4.0 source. Do not enable either source or send anything to test it.

0.26.6: leave `commentary` off without explicit per-binding approval. Explain that public in-turn messages remain visible in Telegram, require provider phase metadata and are distinct from the temporary counter and subagent returns. Run `node --test progress.test.mjs turn.test.mjs` with synthetic inputs. Check verified Reply and single captioned photos, invalid references, opt-out, mismatched turns, ambiguous sends, quiet hours and unchanged final delivery. Never forward the original reference or file, extend automatic memory capture, or start a delegated watch for those inputs. No live test or access change without permission.

0.25.2: test the stable owner/account fingerprint separately from the per-binding destination in `proactive.test.mjs`. Pi Proactive 0.6.0 uses it to resolve universal defaults, never for sending. Do not set defaults, approve destinations or contact a live account.

With Usage 0.1.9 and Scheduler 0.8.6, chat exclusions also block Status quota reads and new Cron commands, menus and activations. Pause schedules separately before excluding Scheduler.
