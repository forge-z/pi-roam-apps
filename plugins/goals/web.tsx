import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  ThingsList,
  type WorkspaceId,
  Translations,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  plugin,
  TaskAltIcon,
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
  type SideCommandsProps,
  type SidePartProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import {
  Availability,
  available,
  labels,
  goals,
  prefTurns,
  prefMinutes,
  prefTokens,
} from "./plugin.ts";
import { Review, type Command } from "./contract.ts";
import { Editor } from "./editor.tsx";
const pane = plugin("forge.goals").sidePart<string | undefined>("pane");
const show = {
  id: goals.id("open"),
  title: labels.message("open"),
  icon: TaskAltIcon,
};

export default defineFacet((_host, self) => {
  display(
    self,
    prefTurns,
    labels.message("displayGroup"),
    labels.message("prefTurns"),
    { "1": "1", "2": "2", "3": "3", "5": "5", "10": "10" },
  );
  display(
    self,
    prefMinutes,
    labels.message("displayGroup"),
    labels.message("prefMinutes"),
    { "5": "5", "10": "10", "15": "15", "30": "30", "60": "60" },
  );
  display(
    self,
    prefTokens,
    labels.message("displayGroup"),
    labels.message("prefTokens"),
    {
      "10000": "10000",
      "30000": "30000",
      "60000": "60000",
      "100000": "100000",
      "200000": "200000",
    },
  );
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: TaskAltIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
  self.contribute(SessionParts, [
    sidePart({
      token: pane,
      title: labels.message("title"),
      icon: TaskAltIcon,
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
    tool(goals.id("shortcut"), 8, Shortcut),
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
      iconStart={<TaskAltIcon />}
      onClick={() =>
        links.open(place, {
          kind: "app",
          app: CodingApp,
          piece: ["~side", pane.part],
        })
      }
    >
      Goals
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
  const suggested = {
    turns: Number(useDisplay(prefTurns)),
    minutes: Number(useDisplay(prefMinutes)),
    tokens: Number(useDisplay(prefTokens)),
  };
  if (!api) return <p>Open Goals in an owner-only session.</p>;
  return (
    <Editor
      key={session}
      suggested={suggested}
      send={async (input: Command) => {
        const result = await act.overlap((ctx) => api.change(input, ctx));
        if (result.kind !== "done") throw Error("Unavailable");
        return result.value;
      }}
    />
  );
}
