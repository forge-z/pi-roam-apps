import { ThingsList, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  Translations,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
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
  type SideCommandsProps,
  type SidePartProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import {
  Availability,
  labels,
  stats,
  prefPeriod,
  prefDepth,
} from "./plugin.ts";
import { Dashboard } from "./dashboard.tsx";
import { Review } from "./contract.ts";
const pane = plugin("forge.stats").sidePart<string | undefined>("pane");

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
    {
      day: "24 hours",
      hour: "Last hour",
      week: "7 days",
      "30d": "30 days",
      "90d": "90 days",
      sample: "All sampled",
    },
  );
  display(
    self,
    prefDepth,
    labels.message("displayGroup"),
    labels.message("prefDepth"),
    { "250": "250", "2500": "2500", "10000": "10000" },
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
      component: View,
      commands: Commands,
      route: {
        parse: (segments) =>
          segments.length === 0 ? { value: undefined, inner: [] } : undefined,
        format: () => [],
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
  return (
    found.kind === "ready" &&
    found.held.data.list.rows.some(
      (r) => r.available && r.letIn && !r.hidden && !r.blocked,
    )
  );
}
function Commands({ open, session }: SideCommandsProps<string | undefined>) {
  useCommand(show, useAvailable(session) ? () => open() : undefined);
  return null;
}
function Shortcut() {
  const page = usePageView(),
    links = useLinks();
  if (
    !useAvailable(
      page.kind === "app" ? page.path.at(-1)?.workspace : undefined,
    ) ||
    page.kind !== "app" ||
    page.focus?.kind !== "workspace" ||
    page.path.at(-1)?.kind !== SessionWorkspace.name
  )
    return null;
  const place = page.focus;
  return (
    <Button
      hierarchy="tertiary"
      iconStart={<MonitoringIcon />}
      onClick={() =>
        links.open(place, {
          kind: "app",
          app: CodingApp,
          piece: ["~side", pane.part],
        })
      }
    >
      Stats
    </Button>
  );
}
const none = [] as const;
function View(props: SidePartProps<string | undefined>) {
  return useAvailable(props.session) ? <Enabled {...props} /> : null;
}
function Enabled({ session }: SidePartProps<string | undefined>) {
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
