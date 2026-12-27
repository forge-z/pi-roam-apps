---
name: install-pi-office
description: Install local document editing on validated copies.
---

# Install Pi Office 0.4.5

1. Ask before installing either the plugin or the engine. Review this directory at a trusted revision. Confirm Pi Roam 1.12.0, Node 26.15, glibc Linux x64, Landlock, seccomp, executable temporary files and util-linux `setpriv` and `prlimit` on the worker host. Never weaken isolation or restart without permission.
2. From this directory on a matching development checkout run `node --test --test-concurrency=1 *.test.mjs`, TypeScript `--noEmit -p .` and `pi-roam plugin check . --json`. Engine tests skip unless `OFFICE_TEST_BINARY` points to the pinned release executable. Report skips; stop on failure. Review the release, license and digest in `engine.ts`.
3. With explicit approval, run `node install.mjs --install` under the worker account. Downloads about 34 MiB from the upstream GitHub release, checks the hash and runs an isolated version probe. No overwrite or auto-update. If already installed verify with `status`. Stop on incompatible hosts. With the verified local cache, run the suite with `OFFICE_TEST_BINARY` set to the executable and `OFFICE_WORKER_TEST=1` to include the isolated worker creation check.
4. With approval install only this folder via native plugin controls, keeping its source directory. Check `forge.office` loaded and errors. If no tool switches apply, ask before using `forge__office__tools__make({})` in a private session. Verify `forge__office__tools__document({action:'status',format:'xlsx'})`.
5. Ask before live checks. Use only synthetic data in a private test session. Create a spreadsheet, inspect the new basename, edit a copy and verify two different paths and the original value. Do not share externally. Explain formula-cache limits, document disclosure to models, machine scope and cleanup. Distinguish isolated results from live results. Disable via plugin controls; do not delete cache or documents without permission.
6. Version 0.2 requires This device and an owner-only session, including its agent. This narrows the scope of 0.1. Check the Office rail and command on desktop and phone. With permission, in an isolated synthetic session, check agent creation, Take control, edit blocking, Read field, Save a copy, download, Give control back, then agent status and inspection. Never take or return human control on behalf of the owner. A handback starts no model turn. The lock does not cover other tools or survive plugin reload. Get approval before updating a running session.
7. Visual previews are optional. Confirm a working sandboxed Pi Browser Chromium revision 1260 before adding `OFFICE_VISUAL_TEST=1` alongside both test variables above. Never install dependencies without permission or disable the sandbox. Verify the three synthetic formats, the owner panel and worker image result. Explain that this is approximate, can be cropped and may send images to the model for agent requests. If unavailable keep the text view. Do not test private files without permission.
8. For 0.4 use synthetic files to verify tap-to-read, target and original value, discard cancellation, Undo edit, Save a copy, zoom and direct page selection. Test both control states and mobile widths. Preview positions are hints only. Never infer structural addresses from image coordinates. Confirm the reference and re-read the saved copy before distribution.

0.4.1 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. XLSX checks recognize merged ranges with either XML quote style and spaces around the equals sign. These checks are not full spreadsheet validation. A failed staging write triggers cleanup.

0.4.5 verification: run the full synthetic suite serially with `OFFICE_VISUAL_TEST=1 OFFICE_WORKER_TEST=1 OFFICE_TEST_BINARY=$HOME/.cache/forge-office/1.0.166/officecli node --test --test-concurrency=1 *.test.mjs` when the prerequisites above are available. Verify stale reads and saves across two tabs. Worker edits require the exact active basename and `revision` from inspect/create/edit; inspect again after handback. Check shared formulas, nonstandard XML part names and cross-sheet references without replacing formulas. Never infer recalculation from a preview or cache count.

Verify the 0.4.5 session shortcut on desktop and phone: direct when installed alone, under **Tools** with other participating plugins. Check collapse and reopen without granting access or starting any operation.

**0.4.5** · The file picker indicates its 200-file limit when full.
