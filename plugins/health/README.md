# Pi Health

[Português](README.pt-BR.md) · [Install and verify](SKILL.md) · 0.3.0 · Pi Roam 1.12.0

Open **Health** from the rail or phone drawer (under **Tools** when grouped), or use **Open Health** in an owner-only session. **Both modes are off by default.** Opening the panel checks for an existing watch; it never starts one. Only the owner can opt in, separately for each session. Both modes start at the current end of the main conversation, without backfill.

- **Panel only → Start observing**: check while the panel is visible, every 30 seconds or on **Refresh**. Closing the panel clears its results and does not start continuous monitoring.
- **Start continuous monitoring**: wait for **Last checked**. The local server checks again 30 seconds after each check, even with the panel or browser closed. This can keep the session worker awake. Reopen Health in the same session to see results. **Refresh** reads the latest snapshot, not the worker. One watch per session, up to four per Pi; no session directory or automatic selection.
- **Stop & clear** in the active mode before sharing. Continuous monitoring also stops and clears on loss of privacy or access, a failed or timed-out check (20 seconds), a changed agent or main conversation, or shutdown of the plugin’s server component. Restoring access or restarting Pi does not resume it. If the panel loses contact, its status is unknown: reconnect and verify before assuming it stopped.

## Check server resources once

In **Pi server**, select **Check resources** for a timestamped snapshot, even with both tool watches off. This measures the Pi server, not the browser, a remote session machine or an individual process. CPU is the busy share across cores over about 250 ms; RAM is total minus free (including cache); disk is the share of blocks used on the system volume. Containers may report host counters rather than their own limits. Missing or invalid readings show **Unavailable**.

Only the owner in a private, enabled session can request a snapshot. The server checks access before and after reading. Only rounded percentages and the time reach the panel: no paths, device names, process lists or file contents. Opening the panel, **Refresh** and either tool watch never sample resources. Select **Check resources** again to replace the snapshot, or **Clear snapshot** to discard it. Closing the panel also clears it. No resource history or background checks.

## Read the panel

- **Tool errors are not service outages.** Only top-level `read`, `write`, `edit`, `bash` and `codemode` results count. A bad path can make `read` fail. A successful `codemode` may hide an inner failure. No nested calls, other tools, subagents, scheduled jobs, integration uptime or accounts are measured.
- Two consecutive errors from the same tool within 15 minutes open an incident. Other tools do not interrupt the streak. Further errors within 15 minutes of the previous error do not repeat the incident. A subsequent result without the error flag records recovery.
- **Unknown** means no evidence, a result older than 15 minutes, or a delayed check (over 60 seconds). Time alone never records recovery. After a late server wake or clock reversal, continuous monitoring starts at a new baseline and reports a gap.
- The worker checks up to 200 new native Durable entries per scan, in order. Heavy traffic or a hidden panel in panel-only mode can leave results out. Missing anchors, resets and inconsistent evidence break streaks and mark gaps. **Skipped** counts excluded or invalid results encountered, not entries outside the scan.

## Privacy and retention

The server verifies the owner and sharing of both the session and agent before and after sampling. Continuous monitoring also follows changes to those permissions between checks. A worker method available only to the server projects `ToolResultEntry` metadata: a fixed tool name, timestamp and error flag. No message text, arguments, result content, tool call IDs or custom names reach Health’s panel or history.

Health keeps counts, the last signal per tool and up to 30 incident/recovery transitions in memory per panel or continuous watch. Only the server keeps cursor and access bindings. No diagnostics database, agent tools, AI turns, network probes, notifications, retries or other catalog plugins. Clearing Health does not change Pi’s history. The shared Tools disclosure remembers only its open/closed preference in browser storage. Rail and access checks adapted from Pi Browser (MIT notices included).

**Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. Show the latest 5, 10 or 30 transitions. This is a display limit only. It never starts a watch, changes retention or merges sessions.

**Local access.** Install once. In the chat, bot session or project’s **Settings**, select **Health access → Disable here**. It applies here and below, including future chats, not elsewhere. Restore at the same place under **Disabled here → Enable**. This stops monitoring and drops its temporary results. Restoring access never restarts observation.
