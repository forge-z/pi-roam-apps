import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool, type ShortcutProps } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  ThingsList,
  type SessionId,
  type WorkspaceId,
  Translations,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
  thingPage,
  useAction,
  useHeld,
  useLinks,
  command,
  useCommand,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import {
  composerPart,
  SessionParts,
  sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import {
  Availability,
  available,
  labels,
  voice,
  prefMic,
  micOptions,
} from "./plugin.ts";
import { Review, type Command } from "./contract.ts";
import { Editor } from "./editor.tsx";
import { MicIcon, Microphone, pane } from "./microphone.tsx";
const show = {
  id: voice.id("open"),
  title: labels.message("open"),
  icon: MicIcon,
};

export default defineFacet((_host, self) => {
  display(
    self,
    prefMic,
    labels.message("displayGroup"),
    labels.message("prefMic"),
    micOptions,
  );
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: MicIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
  composerPart(self, {
    slot: "controls",
    part: voice.id("microphone"),
    component: MicShortcut,
  });
  self.contribute(SessionParts, [
    sidePart({
      token: pane,
      title: labels.message("title"),
      icon: MicIcon,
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
    tool(voice.id("shortcut"), 7, Shortcut),
  ]);
  command(self, show);
});
function MicShortcut(props: Parameters<typeof Microphone>[0]) {
  const enabled = useAvailable(props.where.session);
  return useDisplay(prefMic) === "Show" && enabled ? (
    <Microphone {...props} />
  ) : null;
}
function useAvailable(workspace: WorkspaceId | undefined) {
  const found = useHeld(
    ThingsList,
    workspace ? { workspace, kind: Availability.name, from: "" } : undefined,
    ["list"],
  );
  return found.kind === "ready" && found.held.data.list.rows.some(available);
}
const piece = ["~side", pane.part];
function Shortcut({ session, focus }: ShortcutProps) {
  const links = useLinks();
  if (!useAvailable(session) || focus?.kind !== "workspace") return null;
  const open = () => links.open(focus, { kind: "app", app: CodingApp, piece });
  return (
    <Button hierarchy="tertiary" iconStart={<MicIcon />} onClick={open}>
      Voice
    </Button>
  );
}
const none = [] as const;
function Enabled({ session }: { session: SessionId }) {
  const hold = useHeld(Review, { session }, none),
    api = hold.kind === "ready" ? hold.held.plain : undefined;
  const act = useAction(api);
  if (!api) return <p>Open Voice in an owner-only session.</p>;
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
