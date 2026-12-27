import { ThingsList, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  plugin,
  GroupIcon,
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
import { Availability, labels, crm, prefFirst } from "./plugin.ts";
import { Review, type Command } from "./contract.ts";
import { Editor } from "./editor.tsx";
const pane = plugin("forge.crm").sidePart<string | undefined>("pane");

const show = {
  id: crm.id("open"),
  title: labels.message("open"),
  icon: GroupIcon,
};

export default defineFacet((_host, self) => {
  display(
    self,
    prefFirst,
    labels.message("displayGroup"),
    labels.message("prefFirst"),
    {
      Pipeline: "Pipeline",
      "Follow-ups": "Follow-ups",
      Companies: "Companies",
      Contacts: "Contacts",
    },
  );
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: GroupIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
  self.contribute(SessionParts, [
    sidePart({
      token: pane,
      title: labels.message("title"),
      icon: GroupIcon,
      component: View,
      commands: Commands,
      route: {
        parse: (segments) =>
          segments.length === 0 ? { value: undefined, inner: [] } : undefined,
        format: () => [],
      },
    }),
  ]);
  self.contribute(CodingRailSections, [tool(crm.id("shortcut"), 13, Shortcut)]);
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
      iconStart={<GroupIcon />}
      onClick={() =>
        links.open(place, {
          kind: "app",
          app: CodingApp,
          piece: ["~side", pane.part],
        })
      }
    >
      CRM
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
  const first = useDisplay(prefFirst);
  if (!api) return <p>Open CRM in an owner-only session.</p>;
  return (
    <Editor
      key={session}
      first={first}
      send={async (input: Command) => {
        const result = await act.overlap((ctx) => api.change(input, ctx));
        if (result.kind !== "done") throw Error("Unavailable");
        return result.value;
      }}
    />
  );
}
