import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  ThingsList,
  type SessionId,
  type WorkspaceId,
  defineFacet,
  Translations,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  thingPage,
  plugin,
  MonitoringIcon,
  useAction,
  useHeld,
  usePageView,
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
import { Dashboard } from "./dashboard.tsx";
import { Review } from "./contract.ts";
const pane = plugin("forge.stats").sidePart<undefined>("pane");

const show = {
  id: stats.id("open"),
  title: labels.message("open"),
  icon: MonitoringIcon,
};

export default defineFacet((_host, self) => {
  display(
    self,
    prefPeriod,
    labels.message("displayGroup"),
    labels.message("prefPeriod"),
    periodOptions,
    (period) =>
      ({
        day: "24 hours",
        hour: "Last hour",
        week: "7 days",
        "30d": "30 days",
        "90d": "90 days",
        sample: "All sampled",
      })[period],
  );
  display(
    self,
    prefDepth,
    labels.message("displayGroup"),
    labels.message("prefDepth"),
    depthOptions,
  );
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
function useAvailable(workspace: WorkspaceId | undefined) {
  const found = useHeld(
    ThingsList,
    workspace ? { workspace, kind: Availability.name, from: "" } : undefined,
    ["list"],
  );
  return found.kind === "ready" && found.held.data.list.rows.some(available);
}
function Shortcut() {
  const page = usePageView(),
    links = useLinks();
  const here = page.kind === "app" ? page.path.at(-1) : undefined;
  if (
    !useAvailable(here?.workspace) ||
    here?.kind !== SessionWorkspace.name ||
    page.kind !== "app" ||
    page.focus?.kind !== "workspace"
  )
    return null;
  const place = page.focus;
  const open = () =>
    links.open(place, {
      kind: "app",
      app: CodingApp,
      piece: ["~side", pane.part],
    });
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
