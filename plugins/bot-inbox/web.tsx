import {
  defineFacet,
  type SessionId,
  Translations,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import {
  command,
  MonitoringIcon,
  plugin,
  thingPage,
  useAction,
  useCommand,
  useHeld,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import {
  SessionParts,
  sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState } from "react";
import {
  Availability,
  botInbox,
  enabled,
  History,
  labels,
  type Snapshot,
} from "./plugin.ts";
import { Batches } from "./batches.tsx";
import s from "./web.module.css";

const show = {
  id: botInbox.id("open"),
  title: labels.message("open"),
  icon: MonitoringIcon,
};
function useEnabled(session: SessionId) {
  const list = useThings(session, { kind: Availability });
  return list.kind === "ready" && list.rows.some(enabled);
}
export default defineFacet((_, self) => {
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("title"),
    icon: MonitoringIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("hidden"),
  });
  command(self, show);
  self.contribute(SessionParts, [
    sidePart({
      token: plugin("forge.inbox").sidePart<undefined>("history"),
      title: labels.message("history"),
      icon: MonitoringIcon,
      component: function View({ session }) {
        return useEnabled(session) ? (
          <Panel key={session} session={session} />
        ) : null;
      },
      commands: function Commands({ open, session }) {
        useCommand(show, useEnabled(session) ? () => open() : undefined);
        return null;
      },
    }),
  ]);
});

function Panel({ session }: { session: SessionId }) {
  const hold = useHeld(History, { session }, []);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const { overlap } = useAction(api);
  const [revision, refresh] = useState(0);
  const [data, set] = useState<Snapshot | "failed">();
  useEffect(() => {
    set(undefined);
    if (!api) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(10000),
    ]);
    void overlap((ctx) => api.read({}, withAbortSignal(signal, ctx))).then(
      (result) => {
        if (!controller.signal.aborted)
          set(result.kind === "done" ? result.value : "failed");
      },
    );
    return () => controller.abort();
  }, [api, overlap, revision]);
  const loading = hold.kind === "loading" || (api && !data);
  return (
    <div className={s.panel}>
      <header>
        <h2>Bot Inbox History</h2>
        <button
          disabled={!api || loading}
          onClick={() => refresh(revision + 1)}
        >
          Refresh
        </button>
      </header>
      {loading ? (
        <p role="status">Loading recent batches…</p>
      ) : !api || !data || data === "failed" ? (
        <p role="alert">
          History unavailable. Open this pane in an owner-only chat.
        </p>
      ) : !data.linked ? (
        <p role="status">
          History requires one active private pairing with Pi Telegram 0.32.0 or
          later.
        </p>
      ) : !data.rows.length ? (
        <p role="status">
          No recorded batches for the current watch. Empty checks and earlier
          versions’ dispatches are not listed.
        </p>
      ) : (
        <Batches rows={data.rows} />
      )}
    </div>
  );
}
