English · [Português](README.pt-BR.md)

# Pi Roam Apps

Independent plugins for [Pi Roam](https://pi.dev). Install just the folder you need, not the entire catalog.

| Plugin | What it does | Version | Tested against | Install with an agent |
| --- | --- | --- | --- | --- |
| [Pi Browser](plugins/browser/) | Shared live tab in private sessions, with manual takeover. Optional Chromium installer. | 0.2.0 | Pi Roam 1.10.0 (isolated) | [Installation skill](plugins/browser/SKILL.md) |
| [Pi Logins](plugins/logins/) | Owner-only website logins backed by Pi Secrets. | 0.2.0 | Pi Roam 1.10.0 | [Installation skill](plugins/logins/SKILL.md) |
| [Token Speed](plugins/token-speed/) | Last model request’s output tokens per second beside the cost. | 0.1.0 | Pi Roam 1.10.0 | [Installation skill](plugins/token-speed/SKILL.md) |
| [Pi Memory](plugins/memory/) | Notes, conversational checkpoints, project recall, local BM25 search and revision history. | 1.1.0 | Pi Roam 1.10.0 | [Installation skill](plugins/memory/SKILL.md) |
| [Pi Telegram](plugins/telegram/) | Continue a Pi Roam session via private Telegram text without mirroring web chats. | 0.10.0 | Pi Roam 1.10.0 | [Installation skill](plugins/telegram/SKILL.md) |
| [Pi Scheduler](plugins/scheduler/) | Schedule Telegram reminders in conversation. No AI at delivery. | 0.2.0 | Pi Roam 1.10.0 | [Installation skill](plugins/scheduler/SKILL.md) |
| [Pi Exa](plugins/exa/) | Session web search, answers, Agent runs, Websets and a research panel. | 0.1.0 | Pi Roam 1.10.0 | [Installation skill](plugins/exa/SKILL.md) |

## Get started

Choose a plugin, review its code at a revision you trust and give your Pi Roam agent the installation skill at that same revision. Each plugin has its own manifest, test instructions and scope controls. The skills guide installation; they are not runtime dependencies.

This repository contains source code, not your notes, credentials or Pi state. Plugins run inside your Pi: review them before installing. This is a community project, not an official Pi Roam distribution.
