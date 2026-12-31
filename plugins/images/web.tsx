// Session rail and side-part pattern adapted from Pi Browser (MIT, LICENSE.jan).
import { Button } from "@earendil-works/elanor-react";
import {
  defineFacet,
  Translations,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
  command,
  ImageIcon,
  plugin,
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
import { Availability, available, images, labels } from "./plugin.ts";
import { tool, type ShortcutProps } from "./tools.tsx";
import { Editor } from "./editor.tsx";

const pane = plugin("forge.images").sidePart<undefined>("pane");
const show = {
  id: images.id("open"),
  title: labels.message("open"),
  icon: ImageIcon,
};

function useAvailable(workspace: WorkspaceId) {
  const list = useThings(workspace, { kind: Availability });
  return list.kind === "ready" && list.rows.some(available);
}

function Shortcut({ session, focus }: ShortcutProps) {
  const links = useLinks();
  if (!useAvailable(session) || focus?.kind !== "workspace") return null;
  const open = () =>
    links.open(focus, {
      kind: "app",
      app: CodingApp,
      piece: ["~side", pane.part],
    });
  return (
    <Button hierarchy="tertiary" iconStart={<ImageIcon />} onClick={open}>
      Images
    </Button>
  );
}

export default defineFacet((_host, self) => {
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: ImageIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("disabled"),
  });
  self.contribute(SessionParts, [
    sidePart({
      token: pane,
      title: labels.message("title"),
      icon: ImageIcon,
      opens: "open",
      component: function View({ session }) {
        return useAvailable(session) ? <Editor key={session} /> : null;
      },
      commands: function Commands({ open, session }) {
        useCommand(show, useAvailable(session) ? () => open() : undefined);
        return null;
      },
    }),
  ]);
  self.contribute(CodingRailSections, [
    tool(images.id("shortcut"), 15, Shortcut),
  ]);
  command(self, show);
});
