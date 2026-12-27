# Tasks

Pi Tasks tracks one goal and up to 20 ordered steps in a Pi Roam 1.12.0 session. It does not start a background job, schedule work or require a separate service. [Português](README.pt-BR.md) · [Install](SKILL.md)

Ask “Track preparing a report in three steps: outline, draft, review.” The agent creates a **Tasks** board here when needed. Active work shows a compact count and the next step below the composer. Expand it for the checklist, the last note and **Draft continuation**, which inserts a request for review without sending. Open the board for the full plan, including the final state. In a Telegram chat already paired to this session, ask for progress or continuation in ordinary language. No Telegram menu changes or automatic messages.

The coordinating agent uses `forge__tasks__board__plan` to `get`, `start`, `advance`, `block` with a reason, `pause`, `resume` or `cancel`. A step advances only when explicitly marked, not verified by Tasks. Writes check the current revision. Each new goal replaces a completed or cancelled plan; no archive. One local board per session is expected. If there are multiple, the tool refuses to choose. Parent plans are ignored. The main agent and subagents share this board. The prompt hint exposes only state and counts, never task instructions.

**Pause tracking** and **Cancel tracking** change the checklist only. Use Pi's Stop to interrupt an agent; manage scheduled runs separately. Neither a task nor a continuation grants permission for sensitive actions. Use a trusted session: native board access applies, including to people you share with. Viewers can read, editors can update. Never include secrets. Deleting the board does not erase earlier chat messages.

Version 0.1.1 lets the optional Pi Proactive panel read one session-local task through its owner’s read access. No writes, titles in Telegram, steps or notes are passed by this integration.

Version 0.1.2 adds a separate trusted local read adapter for Pi Goals. It returns the current session checklist without the note under the owner’s read grant. It never starts work by itself.

**0.1.4** · When several local boards make the source ambiguous, Proactive treats Tasks as unavailable rather than clearing a previous dismissal.
