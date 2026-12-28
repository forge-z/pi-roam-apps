import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool, type ShortcutProps } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  type SessionId,
  type WorkspaceId,
  Translations,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
  plugin,
  TaskAltIcon,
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
  goals,
  prefTurns,
  turnsOptions,
  prefMinutes,
  minutesOptions,
  prefTokens,
  tokensOptions,
} from "./plugin.ts";
import { Review, type Command } from "./contract.ts";
import { Editor } from "./editor.tsx";
const pane = plugin("forge.goals").sidePart<undefined>("pane");
const show = {
  id: goals.id("open"),
  title: labels.message("open"),
  icon: TaskAltIcon,
};

export default defineFacet((_host, self) => {
  const { message } = labels;
  const group = message("displayGroup");
  display(self, prefTurns, group, message("prefTurns"), turnsOptions);
  display(self, prefMinutes, group, message("prefMinutes"), minutesOptions);
  display(self, prefTokens, group, message("prefTokens"), tokensOptions);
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
    tool(goals.id("shortcut"), 8, Shortcut),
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
    <Button hierarchy="tertiary" iconStart={<TaskAltIcon />} onClick={open}>
      Goals
    </Button>
  );
}
const none = [] as const;
function Enabled({ session }: { session: SessionId }) {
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
