import { Availability } from "./plugin.ts";
import { routerServer } from "./router-server.ts";
import { createHash } from "node:crypto";
import { defineFacet, until } from "@earendil-works/pi-roam/v1";
import {
  admitOwner,
  ServerRuntime,
  thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { Review, Gate, type State } from "./contract.ts";
import { requirePrivate } from "./private.ts";
export default defineFacet((host, part) => {
  thingServer(host, Availability, { implement: () => ({}) });
  routerServer(host, part);
  host.serve(
    Review,
    ({ session }, who, _, self) => {
      if (who.kind !== "person") throw Error("Owner only");
      const runtime = self.registry(ServerRuntime);
      return {
        change: async (input, ctx): Promise<State> => {
          const access = await requirePrivate(session, ctx);
          if (!access.ticks.includes("send")) throw Error();
          const agent = await ctx.get(AgentKind.contract, {
            workspace: session,
            thing: access.agentThing,
          });
          const main = await until(agent.main, (v) => v !== undefined, ctx),
            choice = await until(agent.model, (v) => v !== undefined, ctx);
          if (!main || !choice) throw Error();
          return runtime.value.host.root(async (root) => {
            const catalog = await root.get(SessionModels, {
              workspace: session,
              agents: "own",
            });
            await until(catalog.complete, (v) => v === true, root);
            const group = (await catalog.list!({}, root)).find(
              (g) => g.provider === choice.provider,
            );
            if (!group?.models.some((m) => m.model === choice.model))
              throw Error();
            const target = `${group.name || group.providerName} · ${choice.model} · ${choice.thinking}`;
            const gate = await root.get(Gate, { session });
            const params = { main, choice, owner: who.person };
            const found = await gate.check(params, root);
            const revision = createHash("sha256")
              .update(
                JSON.stringify([
                  session,
                  access.agentThing,
                  params,
                  target,
                  found,
                ]),
              )
              .digest("hex");
            if (input.action === "get") return { ...found, revision, target };
            if (found.status !== "ready" || input.revision !== revision)
              throw Error("Review again");
            const fresh = await requirePrivate(session, ctx);
            if (
              fresh.agentThing !== access.agentThing ||
              !fresh.ticks.includes("send")
            )
              throw Error();
            const result = await gate.check(
              {
                ...params,
                expected: found.revision,
                expires: Date.now() + 5000,
              },
              root,
            );
            if (result.status !== "started") throw Error("Changed");
            return { ...result, target };
          }, ctx);
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
});
