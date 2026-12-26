---
name: install-pi-ask
description: Install Pi Ask 0.1.0 for private clarification choices in Pi Roam 1.12.0.
---

1. Confirm owner approval and Pi Roam 1.12.0. Read the local README. Run `pi-roam plugin check plugins/ask --json` and `node --test plugins/ask/*.test.mjs` from the repository with matching dependencies.
2. Install only `plugins/ask` through Pi Roam. Check loaded status and errors. Never restart, enable extra tools or change access without approval. Do not modify an active question.
3. Web works alone. Optional Pi Telegram 0.20.3 requires separate approval and a verified private binding. Test the integration with `node --test tests/ask.test.mjs`. Never configure bots automatically or answer for the owner.
4. The owner can test a harmless format choice. Explain that only the first choice counts and expires after two minutes. Never use a clarification as consent or a security approval.
