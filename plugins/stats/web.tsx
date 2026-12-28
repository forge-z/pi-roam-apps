import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool, type ShortcutProps } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  type SessionId,
  type WorkspaceId,
  defineFacet,
  Translations,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
  thingPage,
  plugin,
  MonitoringIcon,
  useAction,
  useHeld,
  useThings,
  useLinks,
  command,
  useCommand,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import {
  SessionParts,
  sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import {
  Availability,
  available,
  labels,
  stats,
  prefPeriod,
  periodOptions,
  prefDepth,
  depthOptions,
} from "./plugin.ts";
import { Dashboard, periods } from "./dashboard.tsx";
import { Review } from "./contract.ts";
const pane = plugin("forge.stats").sidePart<undefined>("pane");

const show = {
  id: stats.id("open"),
  title: labels.message("open"),
  icon: MonitoringIcon,
};

export default defineFacet((_host, self) => {
  const group = labels.message("displayGroup");
  display(
    self,
    prefPeriod,
    group,
    labels.message("prefPeriod"),
    periodOptions,
    (period) => periods[period],
  );
  display(self, prefDepth, group, labels.message("prefDepth"), depthOptions);
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: MonitoringIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
  self.contribute(SessionParts, [
    sidePart({
      token: pane,
      title: labels.message("title"),
      icon: MonitoringIcon,
      component: function View({ session }) {
        return useAvailable(session) ? <Enabled session={session} /> : null;
      },
      commands: function Commands({ open, session }) {
        useCommand(show, useAvailable(session) ? () => open() : undefined);
        return null;
      },
    }),
  ]);
  self.contribute(CodingRailSections, [
    tool(stats.id("shortcut"), 10, Shortcut),
  ]);
  command(self, show);
});
function useAvailable(workspace: WorkspaceId) {
  const list = useThings(workspace, { kind: Availability });
  return list.kind === "ready" && list.rows.some(available);
}
const piece = ["~side", pane.part];
function Shortcut({ session, focus }: ShortcutProps) {
  const links = useLinks();
  if (!useAvailable(session) || focus?.kind !== "workspace") return null;
  const open = () => links.open(focus, { kind: "app", app: CodingApp, piece });
  return (
    <Button hierarchy="tertiary" iconStart={<MonitoringIcon />} onClick={open}>
      Stats
    </Button>
  );
}
const none = [] as const;
function Enabled({ session }: { session: SessionId }) {
  const hold = useHeld(Review, { session }, none),
    api = hold.kind === "ready" ? hold.held.plain : undefined;
  const act = useAction(api);
  const period = useDisplay(prefPeriod),
    depth = useDisplay(prefDepth);
  if (!api) return <p>Open Stats in an owner-only session.</p>;
  return (
    <Dashboard
      key={session}
      initial={period}
      depth={depth}
      read={async (period, limit, signal) => {
        const result = await act.overlap((ctx) =>
          api.read({ period, limit }, withAbortSignal(signal, ctx)),
        );
        if (result.kind !== "done") throw Error("Unavailable");
        return result.value;
      }}
    />
  );
}
