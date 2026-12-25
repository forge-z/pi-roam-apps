# Pi Fallback

[Português](README.pt-BR.md) · v0.1.0 · Pi Roam 1.10.0 · [Installation](SKILL.md)

Recover an **answer**, not an autonomous workflow. In an owner-only session open **Tools → Fallback** (or **Fallback** by itself). This plugin never selects a model, signs in, schedules work or sends a Telegram message.

1. Check the unfinished work in the main conversation. Do not resend your prompt. If any external action is uncertain, verify it first.
2. Choose a different model ID in the normal main model picker. This also changes the session default, including for future tasks. Avoid concurrent work and settings changes.
3. Refresh the panel. Review the provider and model. **Review & continue** asks permission to send existing context, including tool results, to that provider. Usage may cost money.
4. Check the main conversation for the answer. Switch back manually. Continue any further work separately after checking what actually ran.

The native `continue` admission adds no input. It requires one failed owner input or a single owner-tagged Pi Telegram text with matching bridge request metadata. No Cron, Goals, queued messages, ambiguous tool rounds or other plugins. Only the latest 200 entries are considered. The panel accepts explicit limit signals such as `usage_limit_reached` or `Monthly usage limit reached`, not generic throttling, billing, cancellation or ambiguous ChatGPT hints. Many provider errors will not qualify.

The worker checks the failed submission, committed results, idle state and applied selection in the admission transaction. A conversation-local submission marker and target digest scope answer-only hooks. Keep the plugin installed and enabled during recovery. Tool requests are blocked and end the recovery round; an answer is not guaranteed. Native provider retry and compaction policies still apply. There is no automatic fallback chain: Pi Roam 1.10.0 offers no per-`continue` model override, and changing the main setting affects other work.

Tests: `node --test *.test.mjs` with the Pi Roam testing fixtures and sibling Pi Tasks fixture. No provider accounts required. Pi Tasks is not a runtime dependency.
