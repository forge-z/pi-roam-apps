import { display, useDisplay } from "./display.tsx";
import {
  ThingsList,
  type SessionId,
  defineFacet,
  Translations,
} from "@earendil-works/pi-roam/v1";
import {
  MonitoringIcon,
  thingPage,
  useHeld,
  usePageView,
  useAction,
  createPortal,
} from "@earendil-works/pi-roam/v1/web";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState, useRef } from "react";
import {
  appearance,
  Availability,
  visible,
  usage,
  prefQuotas,
  quotasOptions,
} from "./plugin.ts";
import { Quotas } from "./contract.ts";
import type { Group } from "./source.ts";
const none = [] as const;
function VisibleMonitor({ session }: { session: SessionId }) {
  // Wait for the stored choice before mounting the reader, including on reload.
  const preference = useHeld(MyPreferences, { key: prefQuotas.name }, [
    "current",
  ]);
  const show = useDisplay(prefQuotas) === "Show";
  const page = usePageView();
  const access = useHeld(
    ThingsList,
    { workspace: session, kind: Availability.name, from: "" },
    ["list"],
  );
  return preference.kind === "ready" &&
    show &&
    (page.kind === "app" || page.kind === "target") &&
    page.path.at(-1)?.workspace === session &&
    access.kind === "ready" &&
    access.held.data.list.rows.some(visible) ? (
    <Monitor key={session} session={session} />
  ) : null;
}
function Details({ session }: { session: SessionId }) {
  const hold = useHeld(Quotas, { session }, none);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const action = useAction(api);
  const current = useRef(action);
  current.current = action;
  const [groups, set] = useState<Group[]>([]);
  useEffect(() => {
    if (!api) return;
    let live = true;
    async function refresh() {
      if (!api) return;
      try {
        const r = await current.current.run((ctx) => api.read({}, ctx));
        if (live) set(r.kind === "done" ? JSON.parse(r.value) : []);
      } catch {
        if (live) set([]);
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [api]);
  if (!api || !groups.length) return null;
  const fmt = new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <div
      data-pi-usage=""
      style={{
        fontSize: 12,
        padding: "0 14px 12px",
        fontVariantNumeric: "tabular-nums",
        maxHeight: "32dvh",
        overflowY: "auto",
      }}
    >
      {groups.map((g) => (
        <section key={g.name} style={{ paddingTop: 6 }}>
          <strong>{g.name}</strong>{" "}
          <span style={{ opacity: 0.7 }}>· {fmt.format(g.at)}</span>
          {g.rows.map((r, i) => (
            <div key={i} style={{ marginTop: 5 }}>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  justifyContent: "space-between",
                }}
              >
                <span>
                  {r.label} · {r.used}%
                </span>
                {r.reset && (
                  <span title="Reset" style={{ opacity: 0.8 }}>
                    ↻ {fmt.format(r.reset)}
                  </span>
                )}
              </div>
              <div
                role="meter"
                aria-label={`${g.name} ${r.label} used`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={r.used}
                style={{
                  background: "color-mix(in srgb,currentColor 12%,transparent)",
                  height: 3,
                  marginTop: 3,
                  borderRadius: 2,
                }}
              >
                <div
                  style={{
                    background: "currentColor",
                    height: "100%",
                    width: `${r.used}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
// Pi 1.12 has no cost-detail slot. Mount only inside its existing popup, never replace the footer.
const listeners = new Set<(popup: Element | null) => void>();
let observer: MutationObserver | undefined;
const selector = '[data-figure-detail="cost"]';
function sync() {
  listeners.values().next().value?.(document.querySelector(selector));
}
function Monitor({ session }: { session: SessionId }) {
  const [popup, set] = useState<Element | null>(null);
  useEffect(() => {
    listeners.add(set);
    if (!observer) {
      observer = new MutationObserver((records) => {
        for (const record of records)
          for (const nodes of [record.addedNodes, record.removedNodes])
            for (const n of nodes)
              if (
                n instanceof Element &&
                (n.matches(selector) || n.querySelector(selector))
              )
                return sync();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
    sync();
    return () => {
      listeners.delete(set);
      if (listeners.size) sync();
      else {
        observer?.disconnect();
        observer = undefined;
      }
    };
  }, []);
  return popup ? createPortal(<Details session={session} />, popup) : null;
}

export default defineFacet((_host, self) => {
  self.contribute(Translations, appearance.translations);
  thingPage(self, Availability, {
    title: appearance.message("access"),
    icon: MonitoringIcon,
    configuration: true,
    views: [],
    hiddenLine: appearance.message("unavailable"),
  });
  display(
    self,
    prefQuotas,
    appearance.message("displayGroup"),
    appearance.message("prefQuotas"),
    quotasOptions,
  );
  self.contribute(SessionParts, [
    { slot: "header", part: usage.id("monitor"), component: VisibleMonitor },
  ]);
});
