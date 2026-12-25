---
name: install-forge-pi-fallback
description: Install Pi Fallback for optional automatic routing and manual recovery in Pi Roam.
---

Check Pi Roam 1.10.0 and the manifest for Pi Fallback 0.2.0. Read README.md or README.pt-BR.md. Run `pi-roam plugin check plugins/fallback` from the repository. Install only `plugins/fallback` through Pi Roam's plugin manager with owner approval. Check loaded state and errors; ask separately about any restart. Never prepare pins, activate the route, sign in, change a model, confirm recovery, grant access or run a paid test for the owner. Show the private Tools → Fallback panel. Explain that manual model changes affect the session default. Wait for an idle session before updating or removing the plugin.

For updates and removal, have the owner pause automatic switching and select a regular model first if a route is active. Pair preparation creates a local virtual provider and two archived, tool-free model selections. Only the owner may approve these changes and authorize cross-provider context sharing, tool use and charges. Do not promise detection of generic rate limits. Test with `node --test *.test.mjs` using the synthetic fixtures only.
