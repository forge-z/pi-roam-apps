English · [Português](README.pt-BR.md)

# Pi Telegram 0.2.0

Continue the main conversation of an existing Pi Roam session from one private Telegram bot chat. Text only, one bot per session, one allowlisted user per bot. No public endpoint or webhook: the Pi server long-polls the Telegram Bot API. Use a dedicated bot. The plugin will not remove an existing webhook.

## Setup (Linux, Pi Roam 1.10.0)

1. Install the absolute `plugins/telegram` directory from a trusted checkout through Pi Roam's plugin controls. Confirm `forge.telegram` is loaded. It stays idle until configured. Use a trusted session with a working model and minimal tool permissions.
2. Create a bot in @BotFather and confirm your own numeric Telegram user ID independently. Identify the target Pi session ID and your own Pi person ID, not a workspace, conversation number or display name. An agent can identify the current session and signed-in sender for you. Never give it the token.
3. From this folder, in a private terminal as the Pi service user, run:

```bash
bash configure.sh /absolute/path/to/pi-data SESSION_ID PERSON_ID TELEGRAM_USER_ID
```

Use the current Pi instance data folder (the folder containing `server/` and `workers/`, typically `$HOME/.local/share/pi/pis/default`). Replace placeholders. **Do not append the token.** Enter it at the hidden prompt. For a bot with topics enabled, append the numeric topic ID as the fifth argument; when omitted, only unthreaded messages are accepted. No topic is created automatically. Repeat for other distinct bot/session pairs, up to 32. The script verifies the token and webhook status and refuses duplicates. Use `PI_NODE` to select the Node executable if needed.

4. Wait 10 seconds and send `/start` from the authorized chat. This confirms the Telegram link, not the session. Close that session's web tabs, send a short test question and verify a reply. Open the same session in Pi Roam to check the conversation. With it open, send another question on Telegram: the Telegram reply should arrive silently. A new web question must not ping Telegram. No backlog of suppressed replies is sent later.

## Security and operation

- This is an administrator-configured gateway to an agent with real tools. Pair **only your own** verified IDs. Incoming messages have plugin identity, not the person's identity. The plugin checks the configured Pi person's read/send grants; it does not authenticate a separate Pi login on Telegram. Anyone controlling the paired Telegram account can act through the session. Never use with untrusted co-tenants or share secrets in messages. Bot chats are not end-to-end encrypted.
- `DATA_DIR/server/forge-telegram/bots.json` is a **plaintext** array of `{session, person, user, token, topic?}`. IDs except `topic` are strings. The helper creates a private directory and a 0600 file. Keep the data volume persistent and protect backups. Processes and agents with filesystem access as the Pi user may access this file; use an isolated service account and restrict agent filesystem access. Do not commit or paste it. Config is re-read every five seconds. To disconnect, disable the plugin or remove the binding locally, keeping file permissions. Revoke compromised tokens via BotFather. Changes to configuration restart all listeners.
- Only original private text from the configured chat, sender and topic is accepted. No groups, forwarded messages, attachments, inline approvals, or commands other than `/start`. No web transcript is exported. Only a matching final answer is sent, not tool output streams. Review requests for approvals in Pi Roam. Presence means the mapped person has the session open, including an idle tab.
- One in-flight update per bot. A checkpoint records the offset and pending metadata, not message text. Pi receives a stable request ID; the final answer must match the per-update plugin author tag. On restart, pending work depends on Telegram retaining the unacknowledged update. Old messages before first activation are ignored. A pending response expires after 15 minutes. Outbound delivery favors no duplicates: the offset is saved before sending, so ambiguous failures may lose a reply. Read the Pi transcript if delivery fails. A 409 means check for another poller or webhook; 401 means check the bot token. Do not share raw HTTP logs.

## Verification

Run `node --test *.test.mjs` with the matching Pi Roam package resolvable. Tests use synthetic data, Pi Roam’s test server and scripted model, a mocked Bot API, presence changes, access filters, restart checkpoints and routing. No Telegram credentials are needed. Live verification requires step 4.

## Typing and reactions

For authorized turns the bot sends `typing` immediately and every four seconds while Pi works. It stops on completion, timeout or shutdown. Web presence makes Telegram replies silent; it does not discard them. Web-originated turns remain in Pi.

For ordinary acknowledgements (`ok`, `entendi`, `beleza`) or a single emoji the bridge tries one native reaction on the triggering message. A standalone emoji on the first line can accompany a longer text reply. Questions and common requests for literal output stay text. A failed reaction falls back to the original text. This is a delivery rule, not Fio's separate MCP tool.

Where the Bot API delivers `message_reaction` updates, an added emoji from the paired user on a recent bot reply may start a new turn. The bridge remembers only the latest 512 reply targets and 160-character excerpts in RAM per binding. It ignores unknown messages, removals, other senders and previous conversations. Telegram may restrict incoming reaction updates; private-chat delivery is not guaranteed.

## Conversation delivery (0.2)

Replies reference the incoming message when possible. If the message is gone, Telegram can deliver without the quote. Short answers use native bold, inline code and fenced code entities, not arbitrary HTML. Responses over 4,000 UTF-16 units stay literal and split safely. Telegram formatting rejection (400) falls back to literal text.

One polling response can combine up to four adjacent authorized texts (512 characters each, within two seconds of the first). No artificial wait: separately polled messages remain separate. Commands, replies, reactions and mismatched senders or topics break a batch. The reply references the last message. Checkpoints pin the batch boundary without storing text. Only final correlated answers are sent. No session-wide stop or live drafts.
