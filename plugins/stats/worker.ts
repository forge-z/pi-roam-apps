import {
  allow,
  constant,
  defineFacet,
  deny,
  until,
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import {
  SessionHarness,
  SessionSettings,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Gate } from "./contract.ts";
import { scanHistory } from "./history.ts";

// Keep entry objects on the worker. One bounded scan, no observer or saved data.
export default defineFacet((host) => {
  host.serve(
    Gate,
    (_params, _principal, _admitted, self) => {
      const harness = self.registry(SessionHarness),
        settings = self.registry(SessionSettings);
      return {
        read: async ({ period, limit, main }, ctx) => {
          const opened = await until(harness, (h) => h !== undefined, ctx);
          const known = await until(settings, (v) => v !== undefined, ctx);
          const matchesMain = (value: typeof settings.value) =>
            value?.known && !value.ended && value.main === main;
          if (!opened || opened.closing || !matchesMain(known))
            throw Error("Unavailable");
          const conv = await opened.durable.conversation(
            conversationId(main),
            ctx,
          );
          if (!conv) throw Error("Unavailable");
          return scanHistory(conv, period, limit, ctx, () => {
            const active = settings.value;
            if (
              harness.value !== opened ||
              opened.closing ||
              !matchesMain(active)
            )
              throw Error("Session changed");
          });
        },
      };
    },
    {
      admit: (_, p) =>
        constant(p.kind === "server" ? allow({}) : deny("Server only")),
      untraced: true,
    },
  );
});
