---
name: install-pi-ask
description: Install Pi Ask 0.2.0 for private clarification choices, drafts and partial replies in Pi Roam 1.12.0.
---

1. Confirm owner approval and Pi Roam 1.12.0. Read the local README. Run `pi-roam plugin check plugins/ask --json` and `node --test plugins/ask/*.test.mjs` from the repository with matching dependencies.
2. Install only `plugins/ask` through Pi Roam. Check loaded status and errors. Never restart, enable extra tools or change access without approval. Do not modify an active question.
3. Web works alone. Optional Pi Telegram requires separate approval and a verified private binding. Test the integration with `node --test tests/ask.test.mjs`. Never configure bots automatically or answer for the owner.
4. The owner can test a harmless format choice. A single question takes the first choice. The whole request expires after two minutes. Never use a clarification as consent or a security approval.
5. On web only, demonstrate the README's `more` example. Let the owner save a private draft, submit one reply and reopen the chat. Other questions stay pending. Only a complete set goes to the agent. **Skip and discard all**, timeout or sharing the chat discards partial work. Drafts are scoped to that owner and live card in server memory, not a permanent store. Telegram uses single questions only.

**Agent tools (0.2.0).** From the repository root, run `node --test tests/scope-switches.test.mjs` with synthetic fixtures. Explain **Global → Settings → Agent tools → Ask**, project or session **Override here** and deleting only that local copy to inherit again. Check `choose` independently of **Agents pick their own tools**. Do not change live settings or roles without approval. Only the private main conversation is eligible. Switching the tool off is not an answer to a pending question.

**Local removal.** Install once in Global, not per chat. Explain **Settings → Agent tools → Ask → Disable here** on the inherited entry in the bot’s chat or project, then **Enable** there. Respect **Inherit things** and local overrides. Don’t delete data, change other places or switch permissions. Pending questions close without a choice. This does not erase history or change the Telegram pairing. Run `node --test tests/exclude-tools.test.mjs` from the repository root with synthetic fixtures.
