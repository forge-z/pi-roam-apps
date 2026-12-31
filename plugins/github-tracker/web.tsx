import {
  defineFacet,
  NO_THING,
  type SessionId,
  ShareList,
  Translations,
} from "@earendil-works/pi-roam/v1";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
  CallSplitIcon,
  command,
  plugin,
  thingPage,
  useCommand,
  useHeld,
  useMe,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import {
  SessionParts,
  sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { Tracker } from "./contract.ts";
import {
  Availability,
  available,
  labels,
  ownerOnly,
  tracker,
} from "./plugin.ts";
import { Panel } from "./panel.tsx";

const pane = plugin("forge.github-tracker").sidePart<undefined>("pane");
const show = {
  id: tracker.id("open"),
  title: labels.message("open"),
  icon: CallSplitIcon,
};

function useEnabled(session: SessionId) {
  const me = useMe();
  const access = useThings(session, { kind: Availability });
  return me?.kind === "person" &&
    me.owner &&
    access.kind === "ready" &&
    access.rows.some(available)
    ? me.person
    : undefined;
}

// Drop even an already-open view when the owner shares the chat or agent.
function View({ session }: { session: SessionId }) {
  const owner = useEnabled(session);
  const agents = useThings(session, { kind: AgentKind });
  const agent = agents.kind === "ready" ? agents.rows.at(-1) : undefined;
  const chat = useHeld(
    ShareList,
    owner ? { workspace: session, thing: NO_THING } : undefined,
    ["list"],
  );
  const grants = useHeld(
    ShareList,
    owner && agent?.from === null
      ? { workspace: session, thing: agent.thing }
      : undefined,
    ["list"],
  );
  const privateChat =
    owner &&
    chat.kind === "ready" &&
    grants.kind === "ready" &&
    ownerOnly(chat.held.data.list, owner, session) &&
    ownerOnly(grants.held.data.list, owner, session);
  const hold = useHeld(Tracker, privateChat ? { session } : undefined, []);
  if (!privateChat || hold.kind !== "ready")
    return <p>GitHub Tracker requires an enabled, owner-only chat.</p>;
  return (
    <Panel key={`${owner}:${session}:${agent?.thing}`} api={hold.held.plain} />
  );
}

export default defineFacet((_host, facet) => {
  facet.contribute(Translations, labels.translations);
  thingPage(facet, Availability, {
    title: labels.message("access"),
    icon: CallSplitIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("disabled"),
  });
  facet.contribute(SessionParts, [
    sidePart({
      token: pane,
      title: labels.message("title"),
      icon: CallSplitIcon,
      component: View,
      commands: function Commands({ session, open }) {
        useCommand(show, useEnabled(session) ? () => open() : undefined);
        return null;
      },
    }),
  ]);
  command(facet, show);
});
