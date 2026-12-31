English · [Português](README.pt-BR.md)

# Pi Roam Apps

Independent plugins for [Pi Roam](https://pi.dev). Install just the folder you need, not the entire catalog.

![Pi Viewer showing a 3D gear next to a chat about preparing it for printing](docs/screenshots/viewer.png)

Screenshots with sample data: [Images · square crop](docs/screenshots/images.png) · [Tasks · Kanban](docs/screenshots/tasks.png) · [CRM · follow-ups](docs/screenshots/crm.png) · [Ask · mobile](docs/screenshots/ask-mobile.png)

| Plugin | What it does | Version | Tested against | Install with an agent |
| --- | --- | --- | --- | --- |
| [Pi Ask](plugins/ask/) | Private clarification choices with drafts and partial replies on the web. Optional single questions in Telegram. | 0.2.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/ask/SKILL.md) |
| [Pi Backups](plugins/backups/) | Owner-only file checks and offline encrypted copies for Scheduler, Proactive, Telegram and optional Pi Skills drafts. | 0.3.1 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/backups/SKILL.md) |
| [Pi Bot Inbox](plugins/bot-inbox/) | **Requires the Bot Inbox app in Executor via MCP and Pi Telegram.** Private watches, optional direct replies and batch history. | 0.4.1 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/bot-inbox/SKILL.md) |
| [Pi Browser](plugins/browser/) | Shared live tab in private sessions, with manual takeover. Optional Chromium installer. | 0.5.10 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/browser/SKILL.md) |
| [Pi Clean UI](plugins/clean-ui/) | Optional theme with personal accent and contrast settings. Keeps native controls. | 0.2.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/clean-ui/SKILL.md) |
| [Pi Stats](plugins/stats/) | Private main conversation stats with token counts, costs, latency and prompt-cache diagnostics. | 0.3.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/stats/SKILL.md) |
| [Pi Logins](plugins/logins/) | Owner-only website logins backed by Pi Secrets. | 0.5.7 | Pi Roam 1.12.0 | [Installation skill](plugins/logins/SKILL.md) |
| [Pi Health](plugins/health/) | Owner-only tool error tracking and on-demand server CPU, memory and disk readings. | 0.3.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/health/SKILL.md) |
| [Token Speed](plugins/token-speed/) | Last model request’s output tokens per second beside the cost. | 0.1.6 | Pi Roam 1.12.0 | [Installation skill](plugins/token-speed/SKILL.md) |
| [Pi Memory](plugins/memory/) | Independent notebooks, search with note-revision citations, private decisions and optional Dream reviews. | 1.8.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/memory/SKILL.md) |
| [Pi Telegram](plugins/telegram/) | Private chat, bot exceptions and verified dispatch and answer signals for Cron and Inbox history. | 0.32.1 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/telegram/SKILL.md) |
| [Pi Usage](plugins/usage/) | Subscription usage via official CLIs. Web pace estimates when the quota window is known. Optional Telegram Status. | 0.2.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/usage/SKILL.md) |
| [Pi Scheduler](plugins/scheduler/) | Telegram reminders, approved AI schedules, delivery checks and private history including isolated runs. | 0.14.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/scheduler/SKILL.md) |
| [Pi Tasks](plugins/tasks/) | Session checklist and interactive Kanban board with one current step. No background work. | 0.2.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/tasks/SKILL.md) |
| [Pi Fallback](plugins/fallback/) | Opt-in automatic routing for explicit usage limits in private chat, plus manual answer recovery. | 0.2.5 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/fallback/SKILL.md) |
| [Pi Goals](plugins/goals/) | Bounded checklist runs. Private evidence reviews and deadlines survive restarts; approval does not. | 0.4.8 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/goals/SKILL.md) |
| [Pi GitHub Tracker](plugins/github-tracker/) | Manually refresh open pull requests and issues from public GitHub repositories in a private chat. | 0.1.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/github-tracker/SKILL.md) |
| [Pi Proactive](plugins/proactive/) | Tasks and Goals defaults by project and chat, optional Telegram bot exceptions and private follow-ups. | 0.7.7 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/proactive/SKILL.md) |
| [Pi Voice](plugins/voice/) | Microphone beside Send, main-agent calls, local mic checks and optional verified Live playback. | 0.4.7 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/voice/SKILL.md) |
| [Pi CRM](plugins/crm/) | Private session pipeline, companies, contacts and manual follow-ups. | 0.1.8 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/crm/SKILL.md) |
| [Pi Office](plugins/office/) | Office previews and validated copies. Read-only XLSX tables show formulas, comments and local filters. Linux x64. | 0.5.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/office/SKILL.md) |
| [Pi Viewer](plugins/viewer/) | Rotate and zoom local STL, OBJ and simple faceted STEP models without uploading them. | 0.1.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/viewer/SKILL.md) |
| [Pi Images](plugins/images/) | Crop, resize and convert local PNG, JPEG and GIF stills into PNG or JPEG copies in the browser. | 0.1.0 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/images/SKILL.md) |
| [Pi Skills](plugins/skills/) | Private skill drafts, trigger checks, revision history and text export for review. No installation of drafts. | 0.1.8 | Pi Roam 1.12.0 (isolated) | [Installation skill](plugins/skills/SKILL.md) |
| [Pi Exa](plugins/exa/) | Search, Extract, Agent, Websets and signed monitor feeds. | 0.3.13 | Pi Roam 1.12.0 | [Installation skill](plugins/exa/SKILL.md) |

## One setting, individual exceptions

Install once. Current and future chats in projects or directly under Global use the same plugin. Open a session for session tools. Telegram is not required for the web UI. A default is never an access grant.

- **Your preferences → Preferences → Chat & project defaults**: expand an option. Set **All chats** or choose a project, workspace or chat on the current page’s path. The nearest choice wins. **Inherit** removes one exception. Example: hide the Voice microphone for a project but show it in one chat. The other chats, including new ones, follow the project. This also covers Token Speed, Usage in cost details, the Tasks card, CRM tab, Skills order, Health history length, Stats period and scan limit, and the three Goals form suggestions. Pi stores only personal choices and workspace IDs (up to 256 exceptions per option). These follow the page path, not tool permissions. The last save wins for an option; avoid editing it in two tabs.
- **Global → Settings → Agent tools**: Ask, Browser, Office and Scheduler use Pi's native switches. Use **Override here** or **Disable here** in a project or chat. A native override copies the switch set, not a live merge. Remove the local override to inherit later changes. Switching off a tool does not cancel work or hide the owner's panel.
- **Tools → Proactive → Source defaults**: Tasks and Goals follow Global, then workspace/project and chat in enabled private sessions. Verified Telegram accounts and bot exceptions add two levels; delegated returns are Telegram only. **Telegram** itself has optional account defaults and per-bot fields for menu, progress, receipts, quiet hours and Usage. Pairings, alerts, schedules and permissions are separate.
- **Memory**: separate notebooks; automatic project recall requires an explicit link. **Exa**: optional private search default; a local panel takes priority. **Logins**: one owner vault, separate site and form approvals. **Backups**: instance-wide readiness and offline copies, not per-chat jobs. **Fallback**: available in private chats, but the provider pair and consent to forward context stay local. No chat content, active work, watches or access rights are copied by a display choice.

## Disable one plugin without uninstalling it

Open **Settings** in the chat (including a bot's session) or project, not the installation-wide Plugins page. Use **⋯ → Disable here** on the inherited entry. Restore at the same place under **Disabled here → Enable**. A project exclusion covers current and future chats below that project. Siblings elsewhere are unaffected. You can still see native content or management rows. This does not delete stored data or recall work already sent.

- **Agent tools**: Ask, Browser, Office and Scheduler. Disabling the whole inherited entry is distinct from switching off one agent tool. Existing Crons still run; pause them separately. Stop Bot Inbox before excluding either plugin.
- **[Plugin] access**: Clean UI, CRM, Exa, Fallback, Goals, Health, Images, Logins (Browser use only), Memory, Proactive, Skills, Stats, Tasks, Telegram, Viewer, Token Speed, Usage and Voice. Pi 1.12 exempts these admin-protected entries from the broad **Inherit things** switch. Use **Disable here** explicitly. First finish active work. Pause Fallback and select a regular model before excluding it. Review saved permissions before re-enabling.
- **Usage access** blocks both web and Telegram Status reads. Personal **Hide** affects only the web display. **Backups** and the owner vault are instance-wide, not individual chat features.
- **GitHub Tracker access** blocks new queries without deleting that chat’s repository list.
- **Telegram**: use **Telegram access → Disable here** on the idle bot’s session. The owner can also enforce a separate stop with `"disabled": true` in the private config. Unchanged bots stay connected. Do not send commands while paused: Telegram can deliver queued updates when you resume. See the [safe procedure](plugins/telegram/).

## Get started

Choose a plugin, review its code at a revision you trust and give your Pi Roam agent the installation skill at that same revision. Each plugin has its own manifest, test instructions and scope controls. The skills guide installation; they are not runtime dependencies.

This repository contains source code, not your notes, credentials or Pi state. Plugins run inside your Pi: review them before installing. This is a community project, not an official Pi Roam distribution.

## Optional integrations

[Mobile sign-in with Turnstile](integrations/turnstile/) · Prepare the experimental upstream provider separately. Off by default; not an automatic install.
