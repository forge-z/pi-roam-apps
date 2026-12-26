import { defineFacet } from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Gate, Review } from "./contract.ts";
import { requirePrivate } from "./private.ts";

export default defineFacet((host) => {
  host.serve(
    Review,
    ({ session }, principal, _, self) => {
      if (principal.kind !== "person") throw Error("Owner only");
      const runtime = self.registry(ServerRuntime);
      let cursor: { main: string; head: number; agent: string } | undefined;
      let busy = false;
      return {
        sample: async ({ begin }, ctx) => {
          if (busy || (!begin && !cursor))
            throw Error("Start a new observation");
          busy = true;
          const before = begin ? undefined : cursor;
          cursor = undefined;
          try {
            const { agentThing } = await requirePrivate(session, ctx);
            if (before && before.agent !== agentThing)
              throw Error("Session changed");
            const page = await runtime.value.host.root(
              async (root) =>
                (await root.get(Gate, { session })).scan(
                  before ? { after: before.head } : {},
                  root,
                ),
              ctx,
            );
            const fresh = await requirePrivate(session, ctx);
            if (
              fresh.agentThing !== agentThing ||
              (before && before.main !== page.main)
            )
              throw Error("Session changed");
            const { main, head, ...batch } = page;
            cursor = { main, head, agent: agentThing };
            return batch;
          } finally {
            busy = false;
          }
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
});
