import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool, type ShortcutProps } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  type SessionId,
  type WorkspaceId,
  Translations,
  uuidv7,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
  plugin,
  MonitoringIcon,
  thingPage,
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
  health,
  prefRows,
  rowsOptions,
} from "./plugin.ts";
import { Continuous, Resources, Review } from "./contract.ts";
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
      Health
    </Button>
  );
}
function Enabled({ session }: { session: SessionId }) {
  const [panel] = useState(() => uuidv7());
  const hold = useHeld(Review, { session, panel }, []);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const act = useAction(api);
  const watch = useHeld(Continuous, { session }, []);
  const continuous = watch.kind === "ready" ? watch.held.plain : undefined;
  const manage = useAction(continuous);
  const meter = useHeld(Resources, { session }, []);
  const resources = meter.kind === "ready" ? meter.held.plain : undefined;
  const check = useAction(resources);
  const rows = useDisplay(prefRows);
  if (!api || !continuous) return <p>Open Health in an owner-only session.</p>;
  return (
    <Panel
      key={session}
      rows={Number(rows)}
      resources={
        resources &&
        (async () => {
          const result = await check.run((ctx) =>
            resources.read(
              {},
              withAbortSignal(AbortSignal.timeout(5_000), ctx),
            ),
          );
          if (result.kind !== "done") throw Error("Unavailable");
          return result.value;
        })
      }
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
