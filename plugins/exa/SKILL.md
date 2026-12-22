---
name: install-forge-exa
description: Install and check the Exa web search panel in a private Pi Roam session.
---

# Install Pi Exa

1. Confirm the person wants to install in a private, trusted session. Check Pi Roam 1.10.0, `pi.secrets` loaded and no duplicate `forge.exa`. Explain that people able to instruct this session's agents can trigger spending and access Exa account data.
2. Review `plugins/exa/` at a trusted revision of `forge-z/pi-roam-apps` in a persistent checkout. With the matching Pi Roam package available and its supported Node, run `node --test *.test.mjs` from the plugin folder. Stop on failure.
3. With permission, install only the absolute `plugins/exa` folder via Pi Roam plugin controls. Verify `forge.exa` loaded. Ask before any restart. Reuse the session's panel or call `forge__exa__panel__make({})` once. Open the panel for the person.
4. Ask them to enter a dedicated limited API key directly into the panel's password field. Never request, inspect, log or transmit a key in chat. Do not use an admin key. Saving is not verification.
5. With consent, run a one-result public search; report whether the API was tested separately from the offline suite. Verify the source URL and the same operation via `search`. Do not create billable jobs for testing. Settings can disconnect; cancel remote work separately before uninstalling.
6. Version 0.2.0 serves an anonymous signed monitor endpoint. Explain this and obtain installation approval first. Verify public HTTPS routing only with consent (unsigned POST `/x/forge.exa/webhook` should return 401, not a redirect). Never change proxy or access controls without permission. Only a signed event proves delivery. Optional Pi Telegram 0.10.1 alerts are off by default. Replacing or removing the key clears local monitor data, not remote jobs.
