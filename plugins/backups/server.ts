import { defineFacet } from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { join } from "node:path";
import { Readiness } from "./contract.ts";
import { preflight } from "./sources.ts";
export default defineFacet((host) => {
  host.serve(
    Readiness,
    (_, who, __, self) => {
      const runtime = self.registry(ServerRuntime);
      return {
        check: async () => {
          if (who.kind !== "person") throw Error("Owner only");
          return preflight(join(runtime.value.dataDir, "server"));
        },
      };
    },
    {
      admit: admitOwner,
      untraced: true,
      accepts: {
        1: {
          methods: {
            check: {
              result: ({ scheduler, proactive, telegram }) => ({
                scheduler,
                proactive,
                telegram,
              }),
            },
          },
        },
      },
    },
  );
});
