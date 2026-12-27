---
name: install-token-speed
description: Add output speed beside the Pi Roam composer cost.
---

# Install Token Speed

1. Verify Pi Roam 1.12.0 with pi.transcript enabled and no other ComposerFooterView replacement. Review just this plugin directory.
2. Run `node --test *.test.mjs` with the supported Node version. With permission, install this folder alone via plugin controls. Ask before restarting.
3. Verify forge.token-speed is loaded, check page errors and look for tok/s after a completed model request. Do not send paid test requests without approval. Disable the plugin to return to the native footer.

0.1.2 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. The web facet uses the CSS module types supplied by Pi Roam. No change to token accounting.

**0.1.3 · Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. Show or hide tok/s next to the cost. Hiding it keeps the native footer. No request data is saved in preferences.

**0.1.5 · Disable here.** In a project or chat, use **Settings → Token Speed access → Disable here**. Restore with **Disabled here → Enable** at the same place. The native footer stays, without a speed subscription. Verify only in isolation: `node --test tests/usage.test.mjs` at the repository root.
