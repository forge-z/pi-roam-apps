import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  type Host,
  type Ctx,
  type PiRoamPrincipal,
  type Context,
  type PersonId,
  type SessionId,
  callerKeyOf,
  until,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess } from "@earendil-works/pi-roam/v1/server";
import {
  SessionControl,
  SessionHere,
  AgentKind,
} from "@earendil-works/pi-roam/v1/sessions";
import { telegram } from "./plugin.ts";
import type { BridgeConfig, Pi } from "./bridge.ts";

// Keep Telegram messages attributed to the plugin, never impersonate a browser user.
export function adapter(
  host: Pick<Host<PiRoamPrincipal>, "root">,
  cfg: BridgeConfig,
  context: Context,
): Pi {
  const session = cfg.session as SessionId,
    person = cfg.person as PersonId;
  const callerKey = callerKeyOf({ kind: "person", person });
  async function access<T>(
    fn: (root: Ctx<PiRoamPrincipal>, main: ConversationKey) => Promise<T>,
  ) {
    return host.root(async (root) => {
      const link = await root.get(SessionAccess, { session, callerKey });
      const rights = await until(link.answer, (v) => v !== undefined, root);
      if (!rights?.ticks.includes("send") || !rights.ticks.includes("read"))
        throw Error("Session access denied");
      const agent = await root.get(AgentKind.contract, {
        workspace: session,
        thing: rights.agentThing,
      });
      const main = await until(agent.main, (v) => v !== undefined, root);
      if (!main) throw Error("Session not ready");
      return fn(root, main);
    }, context);
  }
  return {
    main: () => access(async (_, main) => main),
    send: ({ conversation, id, text, tag }) =>
      access(async (root, main) => {
        if (main !== conversation) throw Error("Main changed");
        await (
          await root.get(SessionControl, { session })
        ).send(
          {
            conversation: main,
            author: { kind: "plugin", plugin: telegram.name, name: tag },
            requestId: id,
            text,
          },
          root,
        );
      }),
    inspect: ({ conversation, tag, started }) =>
      access(async (root, main) => {
        if (main !== conversation) return { kind: "skip" as const };
        const answer = await (
          await root.get(SessionControl, { session })
        ).answer({ conversation: main, entries: 100 }, root);
        if (answer.state === "working") return { kind: "wait" as const };
        const last = answer.answers.at(-1);
        if (
          !last ||
          last.author?.kind !== "plugin" ||
          last.author.plugin !== telegram.name ||
          last.author.name !== tag
        )
          return last && last.at >= started
            ? { kind: "skip" as const }
            : { kind: "wait" as const };
        const present = await root.get(SessionHere, { session });
        const list = await until(present.list, (v) => v !== undefined, root);
        return {
          kind: "reply" as const,
          text: last.text,
          present: list.rows.some((row) => row.person === person),
        };
      }),
  };
}
