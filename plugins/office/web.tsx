// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { Button } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  plugin,
  DescriptionIcon,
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
import { office, Desk, type PanelInput } from "./contract.ts";
import { Editor } from "./editor.tsx";
const pane = plugin("forge.office").sidePart<string | undefined>("pane");
const labels = office.messages({
  en: { title: "Office", open: "Open Office" },
});
const show = {
  id: office.id("open"),
  title: labels.message("open"),
  icon: DescriptionIcon,
};
export default defineFacet((_, self) => {
  self.contribute(Translations, labels.translations);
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
    {
      slot: "header",
      part: office.id("shortcut"),
      order: 4,
      component: Shortcut,
    },
  ]);
  command(self, show);
});
function Commands({ open }: SideCommandsProps<string | undefined>) {
  useCommand(show, () => open());
  return null;
}
function Shortcut() {
  const page = usePageView(),
    links = useLinks();
  if (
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
function View({ session }: SidePartProps<string | undefined>) {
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
