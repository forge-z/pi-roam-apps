# Pi Ask

[Português](README.pt-BR.md) · 0.2.0 · Pi Roam 1.12.0 · [Installation](SKILL.md)

Ask a short question when a choice matters: “Which format? List / Table”. In the private main conversation the owner can tap a choice or **Skip** below the web composer. A turn started via Pi Telegram can also show the same question with silent buttons in its original chat. A web request never triggers a Telegram card. No new bot, menu or separate assistant.

The agent calls `forge__ask__tools__choose` with `question` (up to 300 characters), `choices` (2–5 distinct short labels, up to 48 characters each) and `language` (`en` or `pt-BR`). Call it alone. One attempt per input. It waits at most two minutes and returns the first selection as a one-based number and label to the same task. The agent may continue using its existing tools and model budget. Skip, cancellation, loss of access or expiry gives no permission and no default. An interrupted task may end without an answer. Do not resend automatically.

**Clarification, never approval.** The labels are agent-generated data. Never request credentials, payments, publication, access changes or consent with this tool. Existing approval flows remain separate. No scheduled prompts, subagents or shared sessions. No private question database: a conversation marker prevents redispatch, while pending choices and callback keys live in memory. Normal transcript and provider retention still apply. Telegram receives the question and choices for Telegram turns and may retain them; deletion is best effort. Use the buttons, not a typed reply, while waiting. Other Telegram updates remain queued; if the callback is beyond the first 100 updates use the web card. A server or plugin restart can invalidate a card.

## Partial replies · web only

For related questions, include `more` in the same call. For example:

```json
{
  "language": "en",
  "question": "Format?",
  "choices": ["List", "Table"],
  "more": [{ "question": "Length?", "choices": ["Brief", "Detailed"] }]
}
```

- Add 1–4 distinct questions with the same choice limits. On Telegram, omit `more`: a grouped request there returns unanswered without posting any card.
- In a group, tap a choice to save a private draft, or tap it again to clear it. **Submit answer** locks one reply. **Submit drafts** locks several. Other items stay pending, including any drafts not submitted. A stale tab cannot overwrite a newer edit; review the current choices before retrying.
- Only the original owner can resume the card. Drafts and partial replies live in server memory for the same two-minute window, including across a web reconnect. Neither the agent nor Telegram receives them. Once every item is submitted the same tool call returns ordered `answers`, each with a one-based `item`, one-based `choice` and `label`. There is no separate inbox message or approval.
- **Skip and discard all**, timeout, cancellation, sharing the chat, disabling Ask here or restarting the plugin discards the whole unfinished set. There is no automatic submission or extension.

## Agent tools · 0.2.0

Install once in **Global**. Existing and new chats and projects inherit Ask unless **Inherit things** is off. To turn it off for one chat (including a bot’s session) or project and its inheriting chats, open that place’s **Settings → Agent tools → Ask** and choose **Disable here** on the inherited entry. Choose **Enable** there to restore it. Other places are unchanged. Pending questions close without a choice. This does not erase history or change the Telegram pairing.

Set the default in **Global → Settings → Agent tools → Ask**. For an exception, open the project or session (chat) **Settings** and choose **⋯ → Override here** on **Ask**. The local copy starts with the inherited switches. From the next request, the nearest set wins; later changes above don’t merge into it. Delete only the local copy to inherit again.

**Ask a question with buttons** (`choose`) controls clarification buttons in the owner’s private main conversation, not ordinary text questions or approvals.

**Agents pick their own tools** controls the configuration tools separately. Agents still need Admin to change switches.

## Telegram

The optional bridge uses the trusted local server channel `forge.ask.telegram.v1` scoped to the verified turn. Install only trusted server plugins. Run `node --test plugins/ask/*.test.mjs` from the repository and `node --test tests/ask.test.mjs` for the optional bridge. Both use synthetic fixtures only.
