# Pi Stats

[Português](README.pt-BR.md) · [Install](SKILL.md) · 0.3.0 · Pi Roam 1.12.0

In an owner-only session, choose **Stats** on the sidebar or phone drawer (under **Tools** when grouped), or run **Open Stats**. **Read stats** defaults to the last 24 hours within the newest 250 entries. Selecting a period or an **Entry limit** starts a fresh read, as does **Refresh**. For a longer history, choose **2,500** or **10,000** entries. **Cancel** stops the scan and discards its results. Nothing polls or collects in the background.

## What the numbers cover

- The session worker pages backward through this session’s main conversation using `SessionHarness` and Durable `conversation.entries`. Each scan reads up to 2, 20 or 80 pages of 125 entries. The limit includes all entry kinds, not just requests. **Partial scan** means older entries remain and could match the period, even at the maximum limit. **Counted activity** shows the earliest and latest timestamps included, not a guarantee of continuous coverage.
- The rolling filters (1 hour, 24 hours, 7, 30 or 90 days) use request start, tool result creation or input time, measured against a single scan start time. **All sampled** removes only the lower time bound. Missing, invalid or future timestamps are skipped. Entry order is not timestamp order, so an old entry does not end a scan.
- A request is a committed `AssistantEntry`, not a turn or every HTTP attempt. Only `error` counts as a model error. Aborts, length limits and deferrals are separate. Tools count top-level `ToolResultEntry` records and their `isError` flags, not nested calls or unfinished calls without results. Plugin inputs count messages attributed to plugins, not successful jobs. No subagents, separate scheduled conversations, inherited fork history or other sessions.
- Latency uses available `durationMs` including failures: full model response or tool execution, not first token or end-to-end turn. Median averages the two middle values for even samples; p90 uses nearest rank. These statistics use all valid samples across the scanned pages, not averages of page percentiles. Bars compare counts with the most frequent row in each group. Each list keeps the first 64 distinct labels and combines the rest under **(additional labels)**.
- Model token counters are summed independently with coverage per field. Reported total is not reconstructed. Reasoning and images are included in output, 1h writes in cache writes. Zero may be a provider default. Tool usage is excluded. **—** means no usable value.
- USD `usage.cost.total` with `totalFromProvider: true` is provider-reported; otherwise only positive totals count as catalog estimates. A zero estimate can mean unavailable pricing. The model rows also break out reported tokens and both cost sources by provider/model. Never add these as an invoice or infer subscription usage.

## Prompt cache · 0.3.0

**Cache read share** compares read tokens with all prompt tokens (`input + cacheRead + cacheWrite`) across requests with all three counters valid and a positive sum. The 1h write subset is not added again. Check coverage: the independent totals above may include partial records. Zero reads alone do not prove a miss or even cache support.

**Possible repeat** flags a drop in reuse between consecutive requests in entry order to the same provider/model. It asks: what if the earlier cached prefix (reads + writes) was still present? Count the positive gap to the next read, capped at that next request’s input + writes. Each later request contributes at most once. Pairs require an earlier cached prefix, ordered timestamps, complete counters, identifiable labels and normal completions (including tool calls and length limits). No comparable pair means unknown. See the model rows to locate drops.

**Repeat share · est. USD** prorates the later request’s catalog input and write costs by that fraction of non-read tokens. Coverage is priced drops / drops; missing or zero prices for nonempty components are unknown. This estimate overlaps existing costs: do not add it to totals. Compaction, expiry or intentional changes to the prefix can explain a drop. Check whether repeated instructions or tools are changing; Stats does not inspect prompt content, prove duplicate billing or predict savings.

## Access and retention

Owner only. Server checks read access and sharing on the session and agent before and after each scan. The server-only worker endpoint checks the main conversation before and after each page and returns aggregates, including provider, model and tool labels. Stats processes one page at a time. The native cursor and bounded timing samples never leave the worker. Stats does not copy messages, arguments, results or error text into the report, write history, enumerate sessions, call a model or contact external services. Reading can wake the session worker. A snapshot already visible to the owner is not live-revoked; close the pane before sharing. The Tools group may remember its open state locally. Sidebar and access patterns adapted from Pi Browser (MIT notices included).

**0.2.1 · Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. Choose the initial period and entry limit independently. Reading still requires a click and uses only the current main conversation.

**0.2.8 · Local exclusion.** In a chat, bot session or project, choose **Settings → Stats access → Disable here**. This blocks use here and below, not elsewhere. Restore at the same place under **Disabled here → Enable**. Stored data is unchanged.
