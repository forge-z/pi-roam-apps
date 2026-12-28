---
name: install-forge-pi-fallback
description: Install Pi Fallback for optional automatic routing and manual recovery in Pi Roam.
---

Check Pi Roam 1.12.0 and the manifest for Pi Fallback 0.2.5. Read README.md or README.pt-BR.md. Run `pi-roam plugin check plugins/fallback` from the repository. Install only `plugins/fallback` through Pi Roam's plugin manager with owner approval. Check loaded state and errors; ask separately about any restart. Never prepare pins, activate the route, sign in, change a model, confirm recovery, grant access or run a paid test for the owner. Show the private Tools → Fallback panel. Explain that manual model changes affect the session default. Wait for an idle session before updating or removing the plugin.

For both automatic switching and manual recovery via Pi Telegram, a single plain-text message needs the owner tag and matching bridge request metadata. The bot adds the tag only when `memory:true` is effective, set explicitly or inherited from the account default. The tag does not authorize memory capture.

For updates and removal, have the owner pause automatic switching and select a regular model first if a route is active. Pair preparation creates a local virtual provider and two archived, tool-free model selections. Only the owner may approve these changes and authorize cross-provider context sharing, tool use and charges. Do not promise detection of generic rate limits. Test with `node --test *.test.mjs` using the synthetic fixtures only.

Install once for existing and future chats; use **Disable here** explicitly because Pi 1.12 exempts admin-protected markers from **Inherit things**. Before a local exclusion, have the owner wait for idle, pause switching and select a regular model in affected chats. Use **Settings → Fallback access → Disable here** for the chat/bot or project; restore there with **Disabled here → Fallback access → Enable**. Auto cannot dispatch even to the primary while disabled. Stored choices, pairs and consent remain; restoring can resume an enabled route. Do not delete providers or change grants. Also run `node --test tests/exclude-research.test.mjs` from the repository.
