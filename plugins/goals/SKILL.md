---
name: install-pi-goals
description: Install bounded owner-approved Tasks continuation with optional private evidence reviews.
---

# Install Pi Goals 0.4.8

1. Review a trusted revision and confirm Pi Roam 1.12.0, Node 26, Pi Tasks 0.1.6+ and intended session access. Ask before upgrading Tasks, installing Goals, restarting or widening access. The trusted in-process Tasks integration shares only one local checklist under the owner's read grant, not its note. No separate agent credentials or tool are needed.
2. In the repository checkout with matching dependencies run `node --test plugins/goals/*.test.mjs plugins/tasks/*.test.mjs`, `tsc --noEmit -p plugins/goals` and `pi-roam plugin check plugins/goals --json`. Integration tests require the sibling Tasks source and use isolated synthetic model providers. Stop on failure.
3. If approved, install the two directories separately through native controls, Tasks first. Check loaded state and errors. Report isolated and live checks separately. Leave Goals off. Never approve, start or resume autonomous work for the owner.
4. Explain tool access, potential cost overruns, closing the pane and Stop semantics. Only the owner may choose a harmless checklist, review the limits and confirm in an owner-only session. Do not replace an existing checklist to test. Stop Goals before changing access or uninstalling. Check Pi's normal Stop separately for active work.

Goals 0.2 + Telegram 0.17: test the two-turn stall guard, checkpoint, private pairing and optional status using isolated fixtures. Owner opts in separately on each Goals start. Do not enable Telegram notices, Proactive connections or autonomous work on anyone's behalf. Do not reload during live runs or pending approvals.

0.2.3 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. A missing, interrupted or truncated final response cannot confirm completion, trigger another turn or qualify for a terminal alert.

Verify the 0.2.3 session shortcut on desktop and phone: direct when installed alone, under **Tools** with other participating plugins. Check collapse and reopen without granting access or starting any operation.

0.3.0: In isolated tests verify that optional owner review requires a criterion and a deadline within 24 hours, stops at the earlier cap, disables Goals notices and treats completion as unverified until a separate one-use owner confirmation with source and finding. Never confirm for the owner. Explain late or unknown results. Proactive 0.3+ is optional and separately authorized.

0.4.0: Finish existing reviews before upgrade; old memory-only reviews cannot migrate. Explain the opt-in native server record (owner and session), not a secrets vault. In isolated tests restart the synthetic server with active, paused, unverified and verified reviews. Check Off, no worker wake-up or grant replay, Unknown for interrupted work, matching before fresh confirmation, guest and shared-session denials, stale controls, replacement, expiry one hour after the original due time, and cleanup on removal. Never start, confirm or delete on the owner's behalf. Show **Delete review** after stopping; advise clearing before sharing or uninstalling. No new Proactive, Telegram or Scheduler permission.

**0.4.1 · Personal defaults.** Verify with `node --test tests/scope-preferences.test.mjs` at the repository root. In an isolated profile check **Your preferences → Preferences → Chat & project defaults**, **All chats**, a project or chat exception and **Inherit**. Do not change live preferences for testing. Set proposed turns, minutes and tokens independently. These only prefill the start form. Check the actual limits and confirm each run separately. Active runs and notification consent are unaffected.

**0.4.8 · Local access.** In isolated owner fixtures only, check **Settings → Goals access → Disable here** for a chat or bot session and a project. Verify the shortcut, command, pane and server are unavailable there and below, not in sibling projects. Restore via **Disabled here → Enable** at the same place. Check that a run ends even between ticks, the private adapter refuses access and restoration does not resume work. Never widen permissions or change live switches for testing.
