import { IconButton } from "@earendil-works/elanor-react";
import {
  NO_THING,
  ShareList,
  type ShareRow,
  type SessionId,
  type PersonId,
} from "@earendil-works/pi-roam/v1";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
  plugin,
  useHeld,
  useMe,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import {
  type ComposerButtonProps,
  useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";

export const pane = plugin("forge.voice").sidePart<string | undefined>("pane");
export function MicIcon() {
  return (
    <svg
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="9" y="2" width="6" height="13" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
    </svg>
  );
}

// Only open the existing session pane. Never take over the draft or the Send action.
export function Microphone({ where }: ComposerButtonProps) {
  const me = useMe(),
    side = useSessionSide();
  if (
    me?.kind !== "person" ||
    !me.owner ||
    !side ||
    !where.session ||
    !where.conversation ||
    where.workspace !== where.session
  )
    return null;
  return (
    <MainMic
      session={where.session}
      person={me.person}
      conversation={where.conversation}
      open={() => side.open(pane)}
    />
  );
}
function MainMic({
  session,
  person,
  conversation,
  open,
}: {
  session: SessionId;
  person: PersonId;
  conversation: string;
  open: () => void;
}) {
  const main = useMainConversation(session);
  const agents = useThings(session, { kind: AgentKind });
  const agent = agents.kind === "ready" ? agents.rows.at(-1) : undefined;
  const current =
    main.kind === "ready" && main.main === conversation && agent?.from === null;
  const place = useHeld(
    ShareList,
    current ? { workspace: session, thing: NO_THING } : undefined,
    ["list"],
  );
  const access = useHeld(
    ShareList,
    current ? { workspace: session, thing: agent.thing } : undefined,
    ["list"],
  );
  // Visibility only. The server still checks private read/send access on each action.
  function privateList(rows: readonly ShareRow[]) {
    return (
      rows.some(
        (r) =>
          r.owner && r.party.kind === "person" && r.party.person === person,
      ) &&
      rows.every(
        ({ party }) =>
          (party.kind === "person" && party.person === person) ||
          (party.kind === "agent" && party.session === session),
      )
    );
  }
  if (
    !current ||
    place.kind !== "ready" ||
    access.kind !== "ready" ||
    !privateList(place.held.data.list.rows) ||
    !privateList(access.held.data.list.rows)
  )
    return null;
  return (
    <IconButton
      type="button"
      hierarchy="tertiary"
      aria-label="Open Voice"
      title="Open Voice"
      onClick={open}
    >
      <MicIcon />
    </IconButton>
  );
}
