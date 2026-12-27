---
name: install-pi-voice
description: Install the web voice beta without using the microphone or paid services.
---

# Install Pi Voice 0.4.1

1. Review a trusted revision of `plugins/voice`, the web beta limits and both provider protocols. Ask before installation, restart, provider use or wider access. Require Pi Roam 1.12.0, Pi Secrets, Node 26 and a secure browser origin with microphone support.
2. With matching development dependencies run `node --test *.test.mjs`, `tsc --noEmit -p .`, `pi-roam plugin check . --json` here. Tests use synthetic data and no external account. Stop on failures. Install just this directory through native controls; verify loaded state and errors. No Telegram changes.
3. Have the owner tap the microphone beside **Send** in the main conversation of a private session on desktop and mobile. On a narrow screen also check **More (⋯)** if it overflows. Verify that **Open Voice** opens the same panel as the existing shortcut, keeps the typed draft and neither submits nor requests the microphone. Test that the composer shortcut is absent in new sessions, subagent tabs and shared sessions. The repository's synthetic render check is `node --test tests/voice-composer.test.mjs` from its root. Never request, paste or inspect a key or capture the configuration screen. Only the owner enters a key for the selected provider and clicks Connect & list models. Explain account-wide private-session reuse, costs, manual review and provider processing. Do not activate the microphone or confirm hands-free mode for anyone.
4. After owner approval, try a harmless text question, refer to it in manual voice mode and continue in text in the same session. Verify playback, cancellation and microphone release. Only if separately desired, check turn-taking in a quiet room. Report isolated, browser and live account results separately. For rollback, stop capture, disconnect each provider and ask before removal. Provider revocation is separate.
5. For GPT-Live, refresh the OpenAI model list after upgrading. Check Realtime Voice appears only for an eligible key. Explain the two separate billable sessions, AI voice and strict transcript gate, including text fallback. Manual review first. Have the owner use a short, non-sensitive test reply and approve playback separately. Never authorize cloud playback or hands-free access for them. Confirm text, perceived audio, delay and provider charges separately. Leave Telegram unchanged.
6. Version 0.3: invite the owner to try **Test mic & speaker · local** before any provider use. They alone grant microphone access and judge audibility. Distinguish **Record & review** (manual send and playback) from **Start call** (up to five turns, explicit confirmation, automatic submission). Local PT-BR first if supported. Paid Marin requires explicit confirmation. A fresh tap on Replay does not start another render. Check call termination, visibility cleanup, and that automatic fallback never uses an unverified clip. Never claim a successful device test from mocks.

0.3.4 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. Live input ends after ten 100 ms silence frames, not a separate competing timer. This does not verify playback on a device.

Reopening or updating a connection retries cleanup of provider keys. Use synthetic fixtures to check interrupted writes and concurrent changes. Confirm index state separately from Vault removal. Never sweep the Vault or promise recovery of unjournaled handles.

Verify the 0.3.4 session shortcut on desktop and phone: direct when installed alone, under **Tools** with other participating plugins. Check collapse and reopen without granting access or starting any operation.

**0.4.1 · Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. Show or hide the microphone beside Send. Tools → Voice still works. This does not start or stop recording, choose a provider or grant access.
