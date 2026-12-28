# Pi Fallback

[Português](README.pt-BR.md) · v0.2.5 · Pi Roam 1.12.0 · [Installation](SKILL.md)

## Turn Fallback off in one chat or project

Install once. Existing and new chats inherit **Fallback access** from Global. On Pi 1.12, use **Disable here** explicitly: **Inherit things** does not hide this admin-protected marker. Access alone never enables routing. First wait for idle, use **Pause fallback** and select a regular model in each affected chat using Auto. In the chat's or project's Settings, the owner can then choose **Fallback access → Disable here**. This includes bots in the same chat and chats below that project. Restore at that level with **Disabled here → Fallback access → Enable**.

The panel, setup, manual recovery and new Auto calls to **either** model are blocked here. The virtual model may still be listed; leaving Auto selected causes requests to fail rather than silently switching models. Disabling does not cancel requests already sent, change selections or erase the saved pair, archived slots or consent. Restoring access can make a previously enabled route usable again.

## Automatic fallback · Preview (off by default)

This is a virtual text provider, not a second agent doing the work. It routes a single generation inside the existing turn. No core patch, credential copy, background model call, Telegram command or new schedule. Only the owner of an unshared session can configure it.

1. In an idle private session, choose the regular primary model and effort. Open **Tools → Fallback** (or **Fallback** alone). Pick a reserve and review **Prepare pair**. Both must already be available to this agent, with at least 128k context. One fixed pair per session in this preview.
2. Preparation creates a session provider and two empty, archived subagent slots (`fallback-pin-…`). Pi Roam 1.12 loads only models named by native settings, so these slots hold selections. No input, fork, tool access or task is given to them. Leave them archived. Preparation alone does not change the main model or enable switching. If interrupted, check for partial setup before retrying.
3. Select **Pi Fallback • Auto** yourself in the main picker. This changes the session default, including for new conversations. Refresh the pair. **Review & enable** grants persistent permission to send the conversation, including memory context and tool results, to the reserve and let it use the same tools. Either provider may charge you. The virtual picker's zero price is not a quote. Routing uses 128k context, up to 8192 output tokens and the original effort adjusted to provider support. No image or deferred request support.
4. **Pause fallback** prevents new switches, not work already dispatched. Select the regular model again to leave routing entirely. Pause and switch back before changing accounts, sharing, removing or updating. Selecting another model alone does not erase consent. Archived slots and the provider are not automatically deleted.

Only new, individual requests from the owner in the private main chat qualify. On Pi Telegram, both automatic switching and manual recovery require a single plain-text message with the owner tag and matching bridge request metadata. The bot adds the tag only when `memory:true` applies, either explicitly or through the account default. The tag does not authorize memory capture.

The reserve can take over after explicit quota evidence with no partial output. It stays for the rest of that turn on the current worker; the next turn starts with the primary. Reload loses in-flight routing state. Compaction, Cron, Goals and subagent requests never switch. Generic 429s, timeouts, billing, cancellation and ambiguous ChatGPT messages alone do not qualify. Some adapters hide the actual limit code; **not every subscription limit is detectable**.

The worker verifies the original submission and up to 200 entries of the current turn. It declines an automatic switch on ambiguous history or failed or outstanding tool calls. It never resubmits the input and rejects identical calls from the alternate, including a reused call ID. This is not an exactly-once guarantee: different tool arguments may have equivalent effects. Keep independent approvals for consequential operations. If the route is unavailable or the reserve fails, check the chat and external results before continuing.

## Manual answer recovery
Recover an **answer**, not an autonomous workflow. In an owner-only session open **Tools → Fallback** (or **Fallback** by itself). This option never changes your model.

1. Check the unfinished work in the main conversation. Do not resend your prompt. If any external action is uncertain, verify it first.
2. Choose a different model ID in the normal main model picker. This also changes the session default, including for future tasks. Avoid concurrent work and settings changes.
3. Refresh the panel. Review the provider and model. **Review & continue** asks permission to send existing context, including tool results, to that provider. Usage may cost money.
4. Check the main conversation for the answer. Switch back manually. Continue any further work separately after checking what actually ran.

The native `continue` admission adds no input. It requires one failed owner input or a single owner-tagged Pi Telegram text with matching bridge request metadata. No Cron, Goals, queued messages, ambiguous tool rounds or other plugins. Only the latest 200 entries are considered. The panel accepts explicit limit signals such as `usage_limit_reached` or `Monthly usage limit reached`, not generic throttling, billing, cancellation or ambiguous ChatGPT hints. Many provider errors will not qualify.

The worker checks the failed submission, committed results, idle state and applied selection in the admission transaction. A conversation-local submission marker and target digest scope answer-only hooks. Keep the plugin installed and enabled during recovery. Tool requests are blocked and end the recovery round; an answer is not guaranteed. Native provider retry and compaction policies still apply.

Tests: `node --test *.test.mjs` with the Pi Roam testing fixtures and sibling Pi Tasks fixture. No provider accounts required. Pi Tasks is not a runtime dependency.
