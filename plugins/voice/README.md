# Pi Voice

0.4.7 · Web beta

[Português](README.pt-BR.md) · [Installation](SKILL.md) · Pi Roam 1.12.0

Talk to the **current main agent**, not a second assistant. In the main conversation of a private owner session, tap the microphone beside **Send** in the web app over HTTPS. No Telegram, separate service, background microphone, worker tools or automatic connection. The pane needs read and send access. One active turn per installation.

**Open Voice** brings up the same panel as **Tools → Voice**. It leaves any draft already typed in Pi’s composer untouched. Opening the panel does not request microphone access, start a call, send a message or contact a speech provider. Choose **Record & review** for manual input or **Start call** for hands-free mode.

On a phone with several extra buttons, look under **More (⋯)** beside Send. The shortcut needs the session's native side area and private access on both the session and its agent. It stays hidden on the new-session screen, in subagent tabs and while access is unresolved. The **Open Voice** command remains available in enabled session frames.

**Test mic & speaker · local** asks to record three seconds of your own voice and replay it on the device. No provider call, transcript, upload or save. If you hear nothing, check microphone permission, media volume and Bluetooth before starting a paid turn.

1. Choose OpenAI or Mistral. Enter the matching API key only in the password field. **Connect & list models** asks that provider's `/v1/models`, then intersects returned IDs with the supported streaming protocols below. No match means no new key is saved. Listing isn't a guarantee of quota or streaming access. **Connection → Refresh models** repeats discovery. Keys in Pi Secrets and the cached supported IDs are shared across this owner's private sessions. Disconnect there before switching keys or uninstalling; revoke at the provider if removal is uncertain.
2. Select a model, click **Record & review**, allow the microphone and wait for **Listening**. Recording stops when you tap **Finish** or after 55 seconds. Review and edit the transcript (up to 4,000 characters). You have at most three minutes to send the voice draft. Hiding the page can discard it, including your edits. In manual mode, only **Send to main agent** submits it. Both modes require an idle main conversation at send time. Voice does not queue messages. Submissions are attributed to Pi Voice, not a signed-in person; existing approval requirements still apply.
3. **Play reply** uses a local Brazilian Portuguese voice, if the browser reports one. Otherwise read the text or use optional Live playback. With a local voice or GPT-Live, **Start call** offers a separate confirmation for automatic submission after pauses and spoken replies. Use a quiet private room, not for sensitive instructions. Other voices, ambient noise and transcription mistakes may send unintended requests. This beta alternates listening and speaking for up to five turns; it is not full duplex. No speech for about 12 seconds or reaching 55 seconds without a pause ends the call without sending the last recording. Speech detection is based on volume, not speaker identity. Platform playback, repeated mic grants and audio routing can vary, especially on mobile.
4. **End call**, hiding the page or closing the pane stops capture. Stopping does not undo a dispatched request or stop ongoing work. Check the conversation before retrying. Playback uses only a matching final answer; after four minutes look in the conversation. A changed main conversation, expired turn or access failure interrupts the flow.

**Call playback.** When available, the local PT-BR voice is the default. With GPT-Live, choose **Reply voice** to opt into paid Marin instead. Without a local voice, GPT-Live calls require explicit paid playback confirmation. A long or unconfirmed reply can be read locally only as disclosed at call confirmation and for a matching authorized reply. Otherwise the text remains. **Mute & end call** discards the current listening turn; it does not undo previous sends or provider charges. **Replay** reuses a checked clip in memory with a fresh tap, without sending the text again. It is not a new cloud request. Clips are not saved; the previous reply is available if the next turn ends in silence. Hiding the page clears playback.

## Data and billing

Outside the local test, audio streams through Pi Roam to the selected service as mono PCM over a server WebSocket. The plugin does not save audio or unsubmitted drafts. Provider policies apply. Sent text and replies remain in the regular chat. Transcription and agent usage can both incur charges, even if you cancel after recording begins. Set limits with your provider. There is no built-in dollar cap. Use the key field, never chat, to enter secrets. No custom endpoint or automatic provider fallback.

- [OpenAI transcription](https://developers.openai.com/api/docs/guides/realtime-transcription): `gpt-live-transcribe`, `gpt-realtime-whisper`.
- [Mistral realtime STT](https://docs.mistral.ai/studio/audio/speech-to-text/transcribe-in-realtime): `voxtral-mini-transcribe-realtime-3`.

Only the listed adapters are supported. The main agent writes the answer. The UI and access checks follow Pi Browser (MIT notices included). The shortcut placement is inspired by [Voice mode](https://github.com/badlogic/pi-roam-voice/tree/3f6ba0f8657dcfe75f9c5135968b4db49070acfe). It uses Pi Roam’s native composer slot and the existing Pi Voice panel; no additional speech service or model download.

## Realtime Voice · OpenAI GPT-Live 1.2

**Voice model** groups the models above under **Transcription**. If the OpenAI catalog includes `gpt-live-1.2`, it also offers **Realtime Voice**. Refresh models after upgrading. This uses the Live WebSocket protocol, not the transcription endpoint. No video. It is intentionally turn-based, not an unrestricted full-duplex call.

- Each capture opens a Live session with client delegation and `store: false`. Only input transcript fragments can reach the draft. Pi discards model output audio and ignores delegation requests: no second assistant can execute actions. Live has no transcript-complete event. The plugin adds a second of silence and waits for a requested close; fragments can be incomplete. Review before sending whenever accuracy matters.
- For a matched main-agent reply of up to 240 characters, **Play with GPT-Live · Marin** asks before sharing that reply with OpenAI. The option expires after 90 seconds. Hands-free confirmation with Marin selected authorizes this for up to five turns. This is a **second billable Live session** per requested reading, even for failed playback. It receives the short reply, formatting instructions and silence, not the microphone or additional chat history. Do not enable this for private material.
- The plugin buffers at most 15 seconds of AI-generated audio. It requires a speech segment, 600 ms of trailing quiet, a matching output transcript (outer whitespace ignored) and a confirmed close. Divergence, missing events or late speech suppress playback. This adds latency; even punctuation changes can cause a text fallback. Transcript checks are not independent audio verification. Read important values in chat. Closing the panel stops local playback but cannot recall data already sent. A lost connection can leave final billing uncertain.

[OpenAI Live WebSockets](https://developers.openai.com/api/docs/guides/voice-websockets?api=live) · [Client delegation](https://developers.openai.com/api/docs/guides/live-delegation) · [Playback controls](https://developers.openai.com/api/docs/guides/voice-server-controls?api=live#check-speech-before-playback)

**0.3.1** · Live input ends after ten 100 ms silence frames, not a separate competing timer. This does not verify playback on a device.

**0.3.2** · Reopening or updating a connection retries cleanup of provider keys. The server journals opaque handles, not secret values. An index change can succeed before Vault removal finishes. After an interruption, check the current state before retrying. Cleanup skips linked handles and cannot recover unrecorded orphans, including a crash between Vault creation and journaling.

**0.3.4** · In the session sidebar or phone drawer, expand **Tools** below Search when two or more compatible shortcuts are installed. A single shortcut stays directly accessible. The group starts collapsed and remembers only its open/closed state in this browser when storage is available.

**0.4.1 · Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. Show or hide the microphone beside Send. Tools → Voice still works. This does not start or stop recording, choose a provider or grant access.

**Local access.** Install once. In the chat, bot session or project’s **Settings**, select **Voice access → Disable here**. It applies here and below, including future chats, not elsewhere. Restore at the same place under **Disabled here → Enable**. The microphone shortcut disappears and any open Voice turn ends. This cannot recall sent requests or charges. Keys stay connected elsewhere. Enabling access does not start a call.
