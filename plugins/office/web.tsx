// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  ThingsList,
  Translations,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  plugin,
  CheckRow,
  DescriptionIcon,
  useAction,
  useHeld,
  usePageView,
  useLinks,
  command,
  useCommand,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import {
  SessionParts,
  sidePart,
  type SideCommandsProps,
  type SidePartProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import {
  office,
  Desk,
  names,
  type PanelInput,
  Tools,
  available,
} from "./contract.ts";
import { Editor } from "./editor.tsx";
const pane = plugin("forge.office").sidePart<string | undefined>("pane");
const labels = office.messages({
  en: {
    title: "Office",
    open: "Open Office",
    note: "Agents work with Office attachments in private owner sessions on This device. This switch doesn’t change your access to the Office panel.",
    document: "Preview documents and create or edit copies",
    hidden:
      "The Office panel and agent tool are disabled here and below. Files are kept.",
  },
});
const show = {
  id: office.id("open"),
  title: labels.message("open"),
  icon: DescriptionIcon,
};
export default defineFacet((_, self) => {
  self.contribute(Translations, labels.translations);
  switchesPage(self, Tools, {
    title: labels.message("title"),
    icon: DescriptionIcon,
    makeRow: CheckRow,
    note: labels.message("note"),
    hiddenLine: labels.message("hidden"),
    switches: names,
    labels: { document: { label: labels.message("document") } },
  });
  self.contribute(SessionParts, [
    sidePart({
      token: pane,
      title: labels.message("title"),
      icon: DescriptionIcon,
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
    tool(office.id("shortcut"), 5, Shortcut),
  ]);
  command(self, show);
});
function useAvailable(workspace: WorkspaceId | undefined) {
  const hold = useHeld(
    ThingsList,
    workspace ? { workspace, kind: Tools.name, from: "" } : undefined,
    ["list"],
  );
  return hold.kind === "ready" && hold.held.data.list.rows.some(available);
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
      iconStart={<DescriptionIcon />}
      onClick={() =>
        links.open(place, {
          kind: "app",
          app: CodingApp,
          piece: ["~side", pane.part],
        })
      }
    >
      Office
    </Button>
  );
}
const none = [] as const;
function View(props: SidePartProps<string | undefined>) {
  return useAvailable(props.session) ? <Enabled {...props} /> : null;
}
function Enabled({ session }: SidePartProps<string | undefined>) {
  const hold = useHeld(Desk, { session }, none),
    api = hold.kind === "ready" ? hold.held.plain : undefined;
  const act = useAction(api);
  if (!api) return <p>Open Office in a private session on This device.</p>;
  return (
    <Editor
      key={session}
      send={async (input: PanelInput) => {
        const result = await act.overlap((ctx) => api.panel(input, ctx));
        if (result.kind !== "done") throw Error("Unavailable");
        return result.value;
      }}
    />
  );
}
