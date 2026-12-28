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
