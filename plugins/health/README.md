# Pi Health

[Português](README.pt-BR.md) · [Install and verify](SKILL.md) · 0.1.0 · Pi Roam 1.12.0

In a private session, open **Health** from the rail or phone drawer (under **Tools** when grouped), or use **Open Health**. Only the owner can select **Start observing**. It starts at the current end of the main conversation. No backfill, no always-on monitor. Use **Refresh** or leave the panel visible for a check every 30 seconds. **Stop & clear** or close the panel to discard the in-memory results. Stop before sharing the session.

## Read the panel

- Two consecutive errors for the same top-level tool no more than 15 minutes apart open an incident. Other tools do not interrupt the streak. Further errors within that window of the previous error don't repeat the incident. A subsequent result without the error flag records recovery. The panel keeps the last 30 incident and recovery transitions.
- **Unknown** means no evidence, a last result older than 15 minutes, or a delayed check. Time alone never records recovery. An error after expiry starts a new streak.
- **Observed tool errors are not confirmed outages.** A bad path can make `read` fail. A successful `codemode` result can hide an inner failure. Health covers only top-level `read`, `write`, `edit`, `bash` and `codemode` in the main conversation, not nested calls, other tool names, subagents, scheduled jobs, service uptime or accounts.
- The worker scans up to 200 new native Durable entries per check, in entry order. A busy or hidden tab may miss results. A lost cursor anchor, reset, or inconsistent evidence breaks continuity and marks a gap. Skipped counts excluded or invalid tool results encountered, not entries outside the scan. An unavailable worker, loss of private access or a changed conversation stops observation on a failed check. Start again to establish a new baseline.

## Privacy

No other catalog plugin required. The server checks owner and sharing permissions on the workspace and agent before and after sampling. A server-only worker method projects native `ToolResultEntry` metadata (`toolName` from a fixed list, `timestamp`, `isError`). No message text, arguments, results, tool call IDs or custom names are copied to the panel. The server holds a temporary cursor per panel. No diagnostics database, agent tools, probes, account requests, notifications, model turns or automatic actions. Clearing Health does not modify Pi’s own history. The shared Tools disclosure remembers only its open/closed preference in browser storage. Rail and access checks adapted from Pi Browser (MIT notices included).
