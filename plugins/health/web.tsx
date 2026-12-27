import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  ThingsList,
  type SessionId,
  type WorkspaceId,
  Translations,
  uuidv7,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  plugin,
  MonitoringIcon,
  thingPage,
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
  health,
  prefRows,
  rowsOptions,
} from "./plugin.ts";
import { Continuous, Review } from "./contract.ts";
import { Panel } from "./editor.tsx";
import { useState } from "react";
const pane = plugin("forge.health").sidePart<undefined>("pane");
const show = {
  id: health.id("open"),
  title: labels.message("open"),
  icon: MonitoringIcon,
};

export default defineFacet((_host, self) => {
  display(
    self,
    prefRows,
    labels.message("displayGroup"),
    labels.message("prefRows"),
    rowsOptions,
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
    tool(health.id("shortcut"), 12, Shortcut),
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
      Health
    </Button>
  );
}
const none = [] as const;
function Enabled({ session }: { session: SessionId }) {
  const [panel] = useState(() => uuidv7());
  const hold = useHeld(Review, { session, panel }, none);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const act = useAction(api);
  const watch = useHeld(Continuous, { session }, none);
  const continuous = watch.kind === "ready" ? watch.held.plain : undefined;
  const manage = useAction(continuous);
  const rows = useDisplay(prefRows);
  if (!api || !continuous) return <p>Open Health in an owner-only session.</p>;
  return (
    <Panel
      key={session}
      rows={Number(rows)}
      control={async (action) => {
        const result = await manage.overlap((ctx) =>
          continuous.control(
            { action },
            withAbortSignal(AbortSignal.timeout(25_000), ctx),
          ),
        );
        if (result.kind !== "done") throw Error("Unavailable");
        return result.value;
      }}
      sample={async (begin) => {
        const result = await act.overlap((ctx) => api.sample({ begin }, ctx));
        if (result.kind !== "done") throw Error("Unavailable");
        return result.value;
      }}
    />
  );
}
