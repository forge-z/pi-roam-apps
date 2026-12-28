import { Availability } from "./plugin.ts";
import { catalog, routerServer, selection } from "./router-server.ts";
import { fingerprint } from "./core.ts";
import { defineFacet } from "@earendil-works/pi-roam/v1";
import {
  admitOwner,
  ServerRuntime,
  thingServer,
} from "@earendil-works/pi-roam/v1/server";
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
          const { agentThing, ticks } = await requirePrivate(session, ctx);
          if (!ticks.includes("send")) throw Error();
          const { main, current } = await selection(session, agentThing, ctx);
          return runtime.value.host.root(async (root) => {
            const group = (await catalog(session, root)).find(
              (g) => g.provider === current.provider,
            );
            if (!group?.models.some((m) => m.model === current.model))
              throw Error();
            const target = `${group.name || group.providerName} · ${current.model} · ${current.thinking}`;
            const gate = await root.get(Gate, { session });
            const params = { main, choice: current, owner: who.person };
            const found = await gate.check(params, root);
            const revision = fingerprint(
              session,
              agentThing,
              params,
              target,
              found,
            );
            if (input.action === "get") return { ...found, revision, target };
            if (found.status !== "ready" || input.revision !== revision)
              throw Error("Review again");
            const fresh = await requirePrivate(session, ctx);
            if (
              fresh.agentThing !== agentThing ||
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
