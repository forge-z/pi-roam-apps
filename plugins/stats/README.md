# Pi Stats

[Português](README.pt-BR.md) · [Install](SKILL.md) · 0.1.0 · Pi Roam 1.12.0

In an owner-only session, choose **Stats** on the sidebar or phone drawer (under **Tools** when grouped), or run **Open Stats**. Select a period or press **Read stats** for the last 24 hours. **Refresh** replaces the snapshot. Nothing polls or collects in the background.

## What the numbers cover

- The worker reads one page of up to **250 latest entries** from this session’s main conversation via `SessionHarness` and Durable `conversation.entries`. The period filters that page, not the other way around. Older entries trigger a partial-coverage notice. The hour, day and week are rolling windows by request start, tool result creation or input timestamp. **All sampled** removes the lower time bound. Missing, invalid or future timestamps are skipped.
- A request is a committed `AssistantEntry`, not a turn or every HTTP attempt. Only `error` counts as a model error. Aborts, length limits and deferrals are separate. Tools count top-level `ToolResultEntry` records and their `isError` flags, not nested calls or unfinished calls without results. Plugin inputs count messages attributed to plugins, not successful jobs. No subagents, separate scheduled conversations or other sessions.
- Latency uses available `durationMs` including failures: full model response or tool execution, not first token or end-to-end turn. Median averages the two middle values for even samples; p90 uses nearest rank. Bars compare counts with the most frequent row in each group.
- Model token counters are summed independently with coverage per field. Reported total is not reconstructed. Reasoning and images are included in output, 1h writes in cache writes. Zero may be a provider default. Tool usage is excluded. **—** means no usable value.
- USD `usage.cost.total` with `totalFromProvider: true` is provider-reported; otherwise only positive totals count as catalog estimates. A zero estimate can mean unavailable pricing. Never add these as an invoice or infer subscription usage.

## Access and retention

Owner only. Server checks read access and sharing on the session and agent before and after each read. The server-only worker endpoint checks the main conversation and returns aggregates, including provider, model and tool labels. Entry objects are transient on the worker. Stats does not copy messages, arguments, results or error text into the report, write history, enumerate sessions, call a model or contact external services. Reading can wake the session worker. A snapshot already visible to the owner is not live-revoked; close the pane before sharing. The Tools group may remember its open state locally. Sidebar and access patterns adapted from Pi Browser (MIT notices included).
