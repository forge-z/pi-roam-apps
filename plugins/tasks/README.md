# Tasks

Pi Tasks tracks one goal and up to 20 ordered steps in a Pi Roam 1.12.0 session. It does not start a background job, schedule work or require a separate service. [Português](README.pt-BR.md) · [Install](SKILL.md)

Ask “Track preparing a report in three steps: outline, draft, review.” The agent creates a **Tasks** board here when needed. Active work shows a compact count and the next step below the composer. Expand it for the checklist, the last note and **Draft continuation**, which inserts a request for review without sending. Open the board for the full plan, including the final state. In a Telegram chat already paired to this session, ask for progress or continuation in ordinary language. No Telegram menu changes or automatic messages.

**0.2.0 · Kanban on Pi Roam 1.12.0.** Expand the progress card and choose **Open Kanban**, or open Tasks and switch between **Checklist** (the default) and **Kanban**. Both show the same session plan. People with write access can drag a card to a highlighted lane or use its destination buttons by keyboard or touch. The lanes stack on narrow screens.

- **In progress** makes the selected step current. The previous one returns to **To do**. Only one step can be current.
- **To do** moves a step to the end, reopening it if necessary. You can defer the current step only if another one can take its place.
- **Done** finishes just that step, not earlier ones. The final move asks for confirmation. Completed and cancelled plans are read-only. If paused or blocked, resolve any blocker and explicitly **Resume tracking** before moving cards.

The order, progress and note stay synchronized with the agent's checklist. Concurrent edits require reviewing the current revision. A manual move skips a revision so Goals cannot count it as an agent advance. Finish or stop approved work separately before reorganizing it. Moving cards does not send a message, authorize work or start or stop an agent. **Tasks access → Disable here** also disables Kanban, without erasing the list.

The coordinating agent uses `forge__tasks__board__plan` to `get`, `start`, `advance`, `block` with a reason, `pause`, `resume` or `cancel`. A step advances only when explicitly marked, not verified by Tasks. Writes check the current revision. Each new goal replaces a completed or cancelled plan; no archive. One local board per session is expected. If there are multiple, the tool refuses to choose. Parent plans are ignored. The main agent and subagents share this board. The prompt hint exposes only state and counts, never task instructions.

**Pause tracking** and **Cancel tracking** change the checklist only. Use Pi's Stop to interrupt an agent; manage scheduled runs separately. Neither a task nor a continuation grants permission for sensitive actions. Use a trusted session: native board access applies, including to people you share with. Viewers can read, editors can update. Never include secrets. Deleting the board does not erase earlier chat messages.

Version 0.1.1 lets the optional Pi Proactive panel read one session-local task through its owner’s read access. No writes, titles in Telegram, steps or notes are passed by this integration.

Version 0.1.2 adds a separate trusted local read adapter for Pi Goals. It returns the current session checklist without the note under the owner’s read grant. It never starts work by itself.

**0.1.4** · When several local boards make the source ambiguous, Proactive treats Tasks as unavailable rather than clearing a previous dismissal.

**0.1.5** · Tasks is available in existing and new project chats. Proactive and Goals now read only the session’s board, like the agent. A board in Global or the project neither supplies a default plan nor blocks a local one.

**0.1.5 · Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. Show or hide the progress card. This leaves the local checklist, agent tools and approved work untouched.

**0.1.9 · Disable here.** Install once. In the settings of a chat (including a bot’s session) or project, choose **Tasks access → Disable here**. This applies to everyone there and below, not to other chats. This hides the progress card and checklist, removes the agent tool and prompt reminder, and stops sharing the checklist with Goals and Proactive. It does not stop work or erase the board. Show **Tasks access** again to restore use with the same permissions. Do not delete content or uninstall the plugin to make a local exception.

On Pi Roam 1.12.0, **Inherit things** does not control the admin-protected **Tasks access** setting. An admin must use **Disable here** to turn off the plugin. Content still follows its own inheritance and sharing rules.
