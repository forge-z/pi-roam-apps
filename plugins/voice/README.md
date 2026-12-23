# Pi Voice

0.1 · Web beta

[Português](README.pt-BR.md) · [Installation](SKILL.md) · Pi Roam 1.10.0

Talk to the **current main agent**, not a second assistant. In an owner-only private session, open **Voice** or **Open Voice** over HTTPS. No Telegram, separate service, background microphone, worker tools or automatic connection. The pane needs read and send access. One active turn per installation.

1. Choose OpenAI or Mistral. Enter the matching API key only in the password field. **Connect & list models** asks that provider's `/v1/models`, then intersects returned IDs with the supported streaming protocols below. No match means no new key is saved. Listing isn't a guarantee of quota or streaming access. **Connection → Refresh models** repeats discovery. Keys in Pi Secrets and the cached supported IDs are shared across this owner's private sessions. Disconnect there before switching keys or uninstalling; revoke at the provider if removal is uncertain.
2. Select a model, click **Start talking**, allow the microphone and wait for **Listening**. **Finish** or 55 seconds stops recording. Review and edit the transcript. **Send to main agent** is the only submission in this default mode. A draft expires in three minutes. Submissions are attributed to Pi Voice, not a signed-in person; existing approval requirements still apply.
3. **Play reply** uses a local Brazilian Portuguese voice, if the browser reports one. Otherwise read the text. With a local voice, **Hands-free call → Start call** offers a separate confirmation for automatic submission after pauses and spoken replies. Use a quiet private room, not for sensitive instructions. Other voices, ambient noise and transcription mistakes may send unintended requests. This beta alternates listening and speaking for up to five turns; it is not full duplex. No speech for about 12 seconds or reaching 55 seconds without a pause ends the call without sending the last recording. Speech detection is based on volume, not speaker identity. Platform playback, repeated mic grants and audio routing can vary, especially on mobile.
4. **End call**, hiding the page or closing the pane stops capture. Stopping does not undo a dispatched request or stop ongoing work. Check the conversation before retrying. Playback uses only a matching final answer; after four minutes look in the conversation. A changed main conversation, expired turn or access failure interrupts the flow.

## Data and billing

Audio streams through Pi Roam to the selected service as mono PCM over a server WebSocket. The plugin does not save audio or unsubmitted drafts. Provider policies apply. Sent text and replies remain in the regular chat. Transcription and agent usage can both incur charges, even if you cancel after recording begins. Set limits with your provider. There is no built-in dollar cap. Use the key field, never chat, to enter secrets. No custom endpoint, automatic provider fallback or model-generated audio replies.

- [OpenAI transcription](https://developers.openai.com/api/docs/guides/realtime-transcription): `gpt-live-transcribe`, `gpt-realtime-whisper`.
- [Mistral realtime STT](https://docs.mistral.ai/studio/audio/speech-to-text/transcribe-in-realtime): `voxtral-mini-transcribe-realtime-3`.

Only these adapters are implemented. General speech-to-speech assistants are deliberately excluded so they cannot independently answer. The UI and access checks follow Pi Browser (MIT notices included).
