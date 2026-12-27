import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  plugin,
  MenuBookIcon,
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
import { skills, prefSort } from "./plugin.ts";
import { Library, type Command } from "./contract.ts";
import { Editor } from "./editor.tsx";
const pane = plugin("forge.skills").sidePart<string | undefined>("pane");
const labels = skills.messages({
  en: {
    displayGroup: "Chat & project defaults",
    prefSort: "Skills · draft order",
    title: "Skills",
    open: "Open Skills",
  },
});
const show = {
  id: skills.id("open"),
  title: labels.message("open"),
  icon: MenuBookIcon,
};

export default defineFacet((_host, self) => {
  display(
    self,
    prefSort,
    labels.message("displayGroup"),
    labels.message("prefSort"),
    { Recent: "Recent", Name: "Name" },
  );
  self.contribute(Translations, labels.translations);
  self.contribute(SessionParts, [
    sidePart({
      token: pane,
      title: labels.message("title"),
      icon: MenuBookIcon,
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
    tool(skills.id("shortcut"), 11, Shortcut),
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
      iconStart={<MenuBookIcon />}
      onClick={() =>
        links.open(place, {
          kind: "app",
          app: CodingApp,
          piece: ["~side", pane.part],
        })
      }
    >
      Skills
    </Button>
  );
}
const none = [] as const;
function View({ session }: SidePartProps<string | undefined>) {
  const hold = useHeld(Library, { session }, none),
    api = hold.kind === "ready" ? hold.held.plain : undefined;
  const act = useAction(api);
  const sort = useDisplay(prefSort);
  if (!api) return <p>Open Skills in an owner-only session.</p>;
  return (
    <Editor
      key={session}
      sort={sort}
      send={async (input: Command) => {
        const result = await act.overlap((ctx) => api.change(input, ctx));
        if (result.kind !== "done") throw Error("Unavailable");
        return result.value;
      }}
    />
  );
}
