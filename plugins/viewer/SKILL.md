---
name: install-pi-viewer
description: Install and verify the local read-only Pi Viewer for STL, OBJ and simple faceted STEP meshes.
---

# Install Pi Viewer 0.1.0

1. Confirm Pi Roam 1.12.0 with Coding and Transcript. Review this plugin directory from a trusted revision. No CAD engine download, model provider, external service or file permission is required. The browser needs Canvas 2D, Pointer Events and ResizeObserver.
2. In this directory on a matching development checkout run `node --test --test-concurrency=1 *.test.mjs`, `tsc --noEmit -p .` and `pi-roam plugin check . --json`. Use synthetic fixtures only. Stop on failure. Report these checks separately from a live installation.
3. Ask before installation, restarting Pi, changing access or live testing. With approval install **only this directory** through Pi’s native plugin controls. Verify `forge.viewer` is loaded without errors. Install once in Global; respect existing inheritance, exclusions and roles.
4. With approval open **Viewer** (under **Tools** when grouped) or **Open Viewer** in a test Coding session. On desktop and phone, rotate the example ring, check its hole from **Top**, zoom, resize the panel and reset. Use **Choose model**, not chat attachments, with synthetic STL and OBJ. Check an unsupported file is refused, no file is uploaded, and **Clear** restores the example. STEP is limited to one faceted shell with simple convex polygon loops. For general STEP or IGES, export triangulated STL or OBJ in CAD first. Never send private models for verification.
5. Explain **Settings → Viewer access → Disable here** for an individual chat or a project and its inheriting chats. With explicit permission verify that the panel and command stop, a sibling outside that scope is unaffected, and **Disabled here → Enable** restores access but not a prior selection. The viewer does not modify source files or give agents access. Use native plugin controls for global disablement only if requested.
