---
name: install-forge-exa
description: Install and check the Exa web search panel in a private Pi Roam session.
---

# Install Pi Exa

1. Confirm the person wants to install in a private, trusted session. Check Pi Roam 1.12.0, `pi.secrets` loaded and no duplicate `forge.exa`. Explain that people able to instruct this session's agents can trigger spending and access Exa account data.
2. Review `plugins/exa/` at a trusted revision of `forge-z/pi-roam-apps` in a persistent checkout. With the matching Pi Roam package available and its supported Node, run `node --test *.test.mjs` from the plugin folder. Stop on failure.
3. With permission, install only the absolute `plugins/exa` folder via Pi Roam plugin controls. Verify `forge.exa` loaded. Ask before any restart. Reuse the session's panel or call `forge__exa__panel__make({})` once. Open the panel for the person.
4. Ask them to enter a dedicated limited API key directly into the panel's password field. Never request, inspect, log or transmit a key in chat. Do not use an admin key. Saving is not verification.
5. With consent, run a one-result public search; report whether the API was tested separately from the offline suite. Verify the source URL and the same operation via `search`. Do not create billable jobs for testing. Settings can disconnect; cancel remote work separately before uninstalling.
6. Since 0.2.0 the plugin serves an anonymous signed monitor endpoint. Explain this and obtain installation approval first. Verify public HTTPS routing only with consent (unsigned POST `/x/forge.exa/webhook` should return 401, not a redirect). Never change proxy or access controls without permission. Only a signed event proves delivery. Optional Pi Telegram 0.23.1 alerts are off by default. Replacing or removing the key clears local monitor data, not remote jobs.
7. Optional since 0.3: only with owner approval, set `privatePanel` in the server's `forge.exa.json` to the connected panel ID, never a key. Every enabled owner-only private session without a local panel can spend credits on public research. In a fresh owner-only private session without a local panel, use the generic request tool in Code mode: `return await tools.forge__exa__panel__request({operation:"search",json:"{}"})`. Expect `A JSON body is required` locally, without an HTTP request to Exa. Do not use the direct `search` tool for this check: it requires `query` and builds the body. `feed` must be denied. Remove the setting to revoke. Do not publish local configuration.
8. In 0.3.1, check the Exa sidebar shortcut in another owner-only private session without a local panel. It should open the original panel, not create one or copy credentials. Verify that a shared session has no fallback shortcut.

0.3.13 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. The Webset items shortcut pre-fills the selected Webset in the advanced request draft. Review it before sending.

Connecting, disconnecting, enrolling a monitor or reading the connected panel’s feed retries cleanup of API keys and webhook secrets. Use synthetic fixtures to check interrupted writes and concurrent changes. Confirm index state separately from Vault removal. Never sweep the Vault or promise recovery of unjournaled handles.

Verify the 0.3.6 session shortcut on desktop and phone: direct when installed alone, under **Tools** with other participating plugins. Check collapse and reopen without granting access or starting any operation.

**0.3.6** · New monitor previews omit links over 650 characters rather than truncating URLs.

Install once for existing and future chats. The owner can use **Settings → Exa access → Disable here** in one chat/bot or project, then **Disabled here → Exa access → Enable** at the same level. Use **Disable here** explicitly because Pi 1.12 exempts admin-protected markers from **Inherit things**. Keep panels, keys and grants intact. Private defaults require access at both ends; disabling the source blocks use elsewhere and suspends monitor alerts, not signed deliveries, remote jobs or charges. Verify exclusions with `node --test tests/exclude-research.test.mjs` from the repository, not a paid call.
