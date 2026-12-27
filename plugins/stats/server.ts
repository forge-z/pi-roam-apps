import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { prefPeriod, prefDepth, Availability } from "./plugin.ts";
import {
  defineFacet,
  until,
  type Ctx,
  type PiRoamPrincipal,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { Gate, limits, Review } from "./contract.ts";
import { requirePrivate } from "./private.ts";

async function target(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
  const { agentThing: thing } = await requirePrivate(session, ctx);
  const agent = await ctx.get(AgentKind.contract, {
    workspace: session,
    thing,
  });
  const main = await until(agent.main, (m) => m !== undefined, ctx);
  if (!main) throw Error("No main conversation");
  return { thing, main };
}
export default defineFacet((host, facet) => {
  thingServer(host, Availability, { implement: () => ({}) });
  facet.contribute(Preferences, [prefPeriod, prefDepth]);
  host.serve(
    Review,
    ({ session }, principal, _, self) => {
      if (principal.kind !== "person") throw Error("Owner only");
      const runtime = self.registry(ServerRuntime);
      return {
        read: async ({ period, limit = limits[0] }, ctx) => {
          const { main, thing } = await target(session, ctx);
          const report = await runtime.value.host.root(async (root) => {
            const gate = await root.get(Gate, { session });
            return gate.read({ period, main, limit }, root);
          }, ctx);
          const check = await target(session, ctx);
          if (check.main !== main || check.thing !== thing)
            throw Error("Session changed");
          return report;
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
});
