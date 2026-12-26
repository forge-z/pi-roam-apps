import { defineFacet } from "@earendil-works/pi-roam/v1";
import { PiSettings, useHeld, useAction } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { backups } from "./plugin.ts";
import { Readiness } from "./contract.ts";
const none = [] as const;
function Row() {
  const hold = useHeld(Readiness, {}, none);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const action = useAction(api);
  const [message, set] = useState("");
  const [busy, setBusy] = useState(false);
  if (!api) return null;
  async function check() {
    if (!api || busy) return;
    setBusy(true);
    set("");
    try {
      const r = await action.run((ctx) => api.check({}, ctx));
      if (r.kind !== "done") throw Error();
      const v = r.value;
      set(
        `Scheduler: ${v.scheduler} · Proactive: ${v.proactive} · Telegram: ${v.telegram} · Pi Skills drafts (optional): ${v.skills}`,
      );
    } catch {
      set("Check unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details style={{ padding: "12px 16px" }}>
      <summary style={{ cursor: "pointer" }}>Pi Backups · Add-on files</summary>
      <p>Check source files only. This does not create or verify a backup.</p>
      <button type="button" disabled={busy} onClick={check}>
        {busy ? "Checking…" : "Check files"}
      </button>
      <p role="status">{message}</p>
      <small>
        Present means basic file checks passed, not database integrity. A missing
        Skills library is omitted; blocked files prevent packing. For encrypted
        copies, use the offline recovery kit in the plugin folder.
        Use native Backup separately for Pi sessions and server data.
      </small>
    </details>
  );
}
export default defineFacet((_, self) => {
  self.contribute(PiSettings, [
    {
      slot: "this-pi",
      part: backups.id("readiness"),
      order: 12,
      component: Row,
    },
  ]);
});
