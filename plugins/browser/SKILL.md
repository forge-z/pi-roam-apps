---
name: install-forge-browser
description: Check prerequisites and install the native shared browser in Pi Roam.
---

# Install Pi Browser 0.5.10

1. Review only `plugins/browser` at a trusted revision. Verify Pi Roam 1.12.0, a non-root runtime and support for sandboxed Chromium on the same machine. Never disable sandboxing. Ask before installing dependencies or changing runtime permissions.
2. Inside that folder with matching dependencies (including pinned playwright-core) run `node --test --test-concurrency=1 *.test.mjs` and `pi-roam plugin check . --json`. Stop if tests fail.
3. Ask before installing that folder, restarting or widening access. Confirm `forge.browser` loaded. On non-root Linux x64 the owner can choose **Install Chromium** in the empty pane if missing. Explain the download (Chrome for Testing and FFmpeg, several hundred MB); only the owner should confirm it. On Debian 13 x64, if the check reports missing libraries, offer the owner **Install libraries** (separate approval, Debian packages unpacked in the private cache). No system package installation or sandbox changes. If the sandbox fails, stop and consult the host operator. With permission, run `node check.mjs` as the Pi user (blank tab only). If `forge.browser.json` sets `executable`, use `node check.mjs <path>` with that exact path instead. Stop on failure. Test owner-only live viewing and takeover on a public test page without secrets. Confirm the agent sees the same tab and cannot read during takeover. Check that explicit handback sends one main-chat notice, not a login confirmation. This may start an agent turn. Report automated and live results separately.
4. Keep Logins disabled unless explicitly authorized. Review and install `forge.logins` 0.5 separately. Validate opt-in on a trusted synthetic HTTPS form, including wrong-origin refusal, manual submit, protected-form refusal and same-tab handback after a safe GET with form history cleared. With permission run `node check-login.mjs` for a sandboxed synthetic form. It always auto-detects Chromium, so a pass may be for a different binary. Unlike **Fill**, **Allow agent** requires an explicit, nonempty `action` on a simple same-origin POST form and no query string or fragment on either the page or destination URL. Never grant access on the owner’s behalf. Explain the 30-day scope, revocation and existing session cookies. Never ask for real credentials.

30 days requires Browser 0.4.3 and Logins 0.5 or later. Existing grants retain their original expiry. Revoke and approve again to renew.

Browser 0.5: with synthetic data, check Phone/Tablet/Desktop, zoom, local panning without page input, Interact and Fit. Pan is not Take control. Check that Refresh logins only requests options and that expiry never repeats fill, grant or submission. Test with synthetic forms only. Distinguish simulated mobile checks from a real device. Do not reload a browser with active tabs or human control without coordinating first.

0.5.1 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. If the requested element is not visible, a screenshot fails instead of capturing the whole page. A change of manual control invalidates pending captures.

0.5.5 verification: run the isolated integrations serially. Check that closing the pane during protected handback keeps manual control. Allow up to 30 seconds for the notice, including access checks. If delivery is uncertain, inspect the chat rather than repeating the action. Verify concurrent tabs and popups, watcher cleanup and idle revalidation with the synthetic tests.

Verify the 0.5.5 session shortcut on desktop and phone: direct when installed alone, under **Tools** with other participating plugins. Check collapse and reopen without granting access or starting any operation.

**0.5.5** · Snapshots include lines that fit exactly at the size limit.

**Local removal.** Install once in Global, not per chat. Explain **Settings → Agent tools → Browser tools → Disable here** on the inherited entry in the bot’s chat or project, then **Enable** there. Respect **Inherit things** and local overrides. Don’t delete data, change other places or switch permissions. This disconnects the pane and stops new Browser actions, including login. It does not give control back, sign you out or revoke login grants. Temporary browser sessions still expire, normally after about ten minutes of inactivity. Opening a fourth may close the least recently used eligible session after more than two idle minutes. Both rules exclude sessions with a viewer, an agent action or a login fill in progress. To limit agents only, use **Override here** and change individual switches; your pane stays available. Run `node --test tests/exclude-tools.test.mjs` from the repository root with synthetic fixtures.

With Logins 0.5.4+, **Settings → Logins access → Disable here** blocks filling and automatic sign-in without disabling Browser. Revoke existing grants separately before disabling if needed.
