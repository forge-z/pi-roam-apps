---
name: install-pi-images
description: Review and install the local Pi Images still-image editor for Pi Roam.
---

# Install Pi Images 0.1.0

1. Review the trusted revision of `plugins/images/`. Confirm Pi Roam 1.12.0, Node 26, native coding and transcript plugins, and a browser with ImageBitmap and Canvas. No credentials, model setup, external codecs, agent tools or expanded access are required.
2. With matching dependencies already available, run `node --test --test-concurrency=1 *.test.mjs`, `tsc --noEmit` and `pi-roam plugin check . --json` from `plugins/images/`. Stop on failure. Tests use synthetic inputs and a disposable Pi server, not the live installation or real browser codecs.
3. Ask before installing, restarting Pi, or changing permissions. If authorized, install **only** `plugins/images/` using native controls. Verify loaded state and report live checks separately.
4. If approved, use a disposable chat and a synthetic picture. Open **Images** under **Tools** or run **Open Images**. Choose a PNG, inspect it, crop, resize, prepare a JPEG and download the copy under a fresh name. Check white behind transparency, the original unchanged, and no chat upload. Test the reverse conversion and GIF as a single still only. Check **Clear**. Never test with private content.
5. For a chat or project exclusion, explain **Settings → Images access → Disable here** and **Disabled here → Enable** at the same place. This removes access below that place without deleting downloads or canceling browser actions already started. Do not change live access for testing. Disable or remove the plugin only with approval.
