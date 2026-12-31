// Session rail based on Pi Browser (MIT, LICENSE.jan and LICENSE.roland).
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  Translations,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
  command,
  plugin,
  ShapesIcon,
  thingPage,
  useCommand,
  useLinks,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import {
  SessionParts,
  sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { Availability, available, labels, viewer } from "./plugin.ts";
import { tool, type ShortcutProps } from "./tools.tsx";
import { Panel } from "./panel.tsx";

const pane = plugin("forge.viewer").sidePart<undefined>("pane");
const show = {
  id: viewer.id("open"),
  title: labels.message("open"),
  icon: ShapesIcon,
};
function useAvailable(workspace: WorkspaceId) {
  const list = useThings(workspace, { kind: Availability });
  return list.kind === "ready" && list.rows.some(available);
}
function Shortcut({ session, focus }: ShortcutProps) {
  const links = useLinks();
  if (!useAvailable(session) || focus?.kind !== "workspace") return null;
  return (
    <Button
      hierarchy="tertiary"
      iconStart={<ShapesIcon />}
      onClick={() =>
        links.open(focus, {
          kind: "app",
          app: CodingApp,
          piece: ["~side", pane.part],
        })
      }
    >
      Viewer
    </Button>
  );
}
export default defineFacet((_host, self) => {
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: ShapesIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
  self.contribute(SessionParts, [
    sidePart({
      token: pane,
      title: labels.message("title"),
      icon: ShapesIcon,
      component: function View({ session }) {
        return useAvailable(session) ? <Panel key={session} /> : null;
      },
      commands: function Commands({ open, session }) {
        useCommand(show, useAvailable(session) ? () => open() : undefined);
        return null;
      },
    }),
  ]);
  self.contribute(CodingRailSections, [
    tool(viewer.id("shortcut"), 14, Shortcut),
  ]);
  command(self, show);
});
