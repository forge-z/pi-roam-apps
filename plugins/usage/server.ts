import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { channel } from "node:diagnostics_channel";
import {
  BACKGROUND_CONTEXT,
  ThingsList,
  type Ctx,
  type SessionId,
  defineFacet,
  contribute,
} from "@earendil-works/pi-roam/v1";
import {
  admitOwner,
  thingServer,
  ServerRuntime,
} from "@earendil-works/pi-roam/v1/server";
import { Availability, visible, usage, prefQuotas } from "./plugin.ts";
import { Quotas } from "./contract.ts";
import { source } from "./source.ts";
import { status } from "./official.ts";
export default defineFacet((host, facet) => {
  facet.contribute(Preferences, [prefQuotas]);
  thingServer(host, Availability, { implement: () => ({}) });
  const read = source();
  async function sample(session: SessionId, ctx: Ctx) {
    const list = await ctx.get(ThingsList, {
      workspace: session,
      kind: Availability.name,
      from: "",
    });
    const allowed = async () => {
      const watch = await list.list.watch(ctx);
      const ok = watch.value.rows.some(visible);
      await watch.stop();
      if (!ok) throw Error("Usage disabled here");
      ctx.abortSignal?.throwIfAborted();
    };
    await allowed();
    const data = await read();
    await allowed();
    return data;
  }
  host.serve(
    Quotas,
    ({ session }, who) => ({
      read: async (_, ctx) => {
        if (who.kind !== "person") throw Error("Owner only");
        return JSON.stringify(await sample(session, ctx));
      },
    }),
    { admit: admitOwner, untraced: true },
  );
  contribute(host, usage.id("status"), (self) => {
    const runtime = self.registry(ServerRuntime);
    const bus = channel("forge.usage.status.v2");
    const offer = (q: unknown) => {
      if (
        !q ||
        typeof q !== "object" ||
        !("offers" in q) ||
        !Array.isArray(q.offers)
      )
        return;
      q.offers.push(async (session: SessionId) => {
        if (!session) return "";
        const lines = (
          await runtime.value.host.root(
            (root) => sample(session, root),
            BACKGROUND_CONTEXT,
          )
        )
          .map((g) => status(g.name, g.rows))
          .filter(Boolean);
        return lines.length
          ? "Usage · used · São Paulo\n" + lines.join("\n")
          : "";
      });
    };
    self.open(
      async () => {
        bus.subscribe(offer);
        return true;
      },
      async () => {
        bus.unsubscribe(offer);
      },
    );
  });
});
