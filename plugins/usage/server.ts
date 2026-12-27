import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { channel } from "node:diagnostics_channel";
import { defineFacet, contribute } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { usage, prefQuotas } from "./plugin.ts";
import { Quotas } from "./contract.ts";
import { source } from "./source.ts";
import { status } from "./official.ts";
export default defineFacet((host, facet) => {
  facet.contribute(Preferences, [prefQuotas]);
  const read = source();
  host.serve(
    Quotas,
    (_, who) => ({
      read: async () => {
        if (who.kind !== "person") throw Error("Owner only");
        return JSON.stringify(await read());
      },
    }),
    { admit: admitOwner, untraced: true },
  );
  contribute(host, usage.id("status"), (self) => {
    const bus = channel("forge.usage.status.v1");
    const offer = (q: unknown) => {
      if (
        !q ||
        typeof q !== "object" ||
        !("offers" in q) ||
        !Array.isArray(q.offers)
      )
        return;
      q.offers.push(async () => {
        const lines = (await read())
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
