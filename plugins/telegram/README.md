# Pi Telegram — routing prototype

Not installable yet. No network calls, credentials or message forwarding. Run `node --test routing.test.mjs` on Node 24+.

One authorized private Telegram chat (optionally a topic) binds to one Pi Roam conversation. Use the same conversation, not a second history. `receive` accepts ordered, authenticated input events. `settle` makes a delivery decision for a final answer. Suppress Telegram while the recipient has the conversation open, if presence is unknown, or when a later web message supersedes the Telegram input. No catch-up notifications. Resume on a fresh Telegram input when away.

The adapter must authenticate the bot and sender, scope bindings to the authorized session, resolve the precise input entry from Durable, verify recipient presence, and persist ordered state and an outbox before dispatch. Never assume the latest answer belongs to a particular request. `SessionControl.answer` alone does not carry the originating entry ID.
