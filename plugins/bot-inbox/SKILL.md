---
name: install-pi-bot-inbox
description: Install Pi Bot Inbox for an existing private Executor Bot Inbox mailbox via MCP and Pi Telegram.
---

# Install Pi Bot Inbox 0.4.1

**Requires the Bot Inbox app in Executor via MCP and Pi Telegram 0.32.0.** Pi Scheduler is not required. If the app is missing, stop. Do not deploy, replace a roster, grant access, sign in or change credentials. The owner controls those steps.

- Confirm Pi Roam 1.12.0 and Node 26.15. Review the local README and code. Only install this folder after approval, never the catalog. Stop a legacy watch before upgrading Scheduler and Telegram. Never copy old approvals or cursors.
- Run `node --test *.test.mjs`, `tsc --noEmit` and `pi-roam plugin check . --json` in this folder. Test with synthetic data; no real calls. Report installation separately.
- Explain private pairing, one mailbox, existing Executor or dedicated read-only login, 24/7 polling every 15 seconds for new watches (existing daytime approvals remain daytime unless separately authorized), expiry, costs and normal session tools. Only the owner can activate **Tools → Bot Inbox → Watch & reply** or **Alerts only**. Prompt rules are not a sandbox. Stop before changing accounts. Never enable for the owner.

Simulate a temporary MCP outage and a denied read. Only the outage should defer to the next eligible slot. Never retry an uncertain send. An update does not restart stopped watches. Review pending items before any new owner approval: it skips existing history.

Pair Pi Bot Inbox 0.4.1 with Pi Telegram 0.32.0. Upgrade Executor Bot Inbox first: new agent watches require `changes({attention:true})` support. Existing watches keep their approved settings. Verify **Tools → Bot Inbox → Availability** and confirmed start/notice counts. Unclaimed events recover; never retry ambiguous dispatches.

Verify **+ → Bot Inbox History** or **Open Bot Inbox History** in a synthetic owner-only chat with one simulated private Telegram pairing. Check chat and project exclusions, restoration, mismatched pairings and empty checks. Only the latest 100 dispatches of the current unexpired watch appear; older untimed receipts stay in the counts. An accepted alert is not a read receipt. A confirmed launch is not completion. Even a matched final answer does not prove a reply or summary was delivered. Never activate a live watch to test history.
