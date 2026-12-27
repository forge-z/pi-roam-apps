import { display, useDisplay } from "./display.tsx";
// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { tool } from "./tools.tsx";
import { Button } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  useAction,
  useHeld,
  usePageView,
  useLinks,
  command,
  useCommand,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import {
  composerPart,
  SessionParts,
  sidePart,
  type SideCommandsProps,
  type SidePartProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { voice, prefMic } from "./plugin.ts";
import { Review, type Command } from "./contract.ts";
import { Editor } from "./editor.tsx";
import { MicIcon, Microphone, pane } from "./microphone.tsx";
const labels = voice.messages({
  en: {
    displayGroup: "Chat & project defaults",
    prefMic: "Voice · microphone beside Send",
    title: "Voice",
    open: "Open Voice",
  },
});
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
    { Show: "Show", Hide: "Hide" },
  );
  self.contribute(Translations, labels.translations);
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
    tool(voice.id("shortcut"), 7, Shortcut),
  ]);
  command(self, show);
});
function MicShortcut(props: Parameters<typeof Microphone>[0]) {
  return useDisplay(prefMic) === "Show" ? <Microphone {...props} /> : null;
}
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
      iconStart={<MicIcon />}
      onClick={() =>
        links.open(place, {
          kind: "app",
          app: CodingApp,
          piece: ["~side", pane.part],
        })
      }
    >
      Voice
    </Button>
  );
}
const none = [] as const;
function View({ session }: SidePartProps<string | undefined>) {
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
