// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  ThingsList,
  type SessionId,
  type WorkspaceId,
  Translations,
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
import { Availability, available, labels, proactive } from "./plugin.ts";
import { Review, type Command } from "./contract.ts";
import { Editor } from "./editor.tsx";
const pane = plugin("forge.proactive").sidePart<undefined>("pane");
const show = {
  id: proactive.id("open"),
  title: labels.message("open"),
  icon: MonitoringIcon,
};
export default defineFacet((_, self) => {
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
    tool(proactive.id("shortcut"), 6, Shortcut),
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
      Proactive
    </Button>
  );
}
const none = [] as const;
function Enabled({ session }: { session: SessionId }) {
  const hold = useHeld(Review, { session }, none),
    api = hold.kind === "ready" ? hold.held.plain : undefined;
  const act = useAction(api);
  if (!api) return <p>Open Proactive in an owner-only session.</p>;
  return (
    <Editor
      key={session}
      send={async (input: Command) => {
        const result = await act.overlap((ctx) => api.change(input, ctx));
        if (result.kind !== "done") throw Error("Unavailable");
        return result.value;
      }}
    />
  );
}
