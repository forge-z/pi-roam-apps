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
import { summarize } from "./core.ts";

// Keep entry objects on the worker. One bounded read, no observer or saved data.
export default defineFacet((host) => {
  host.serve(
    Gate,
    (_params, _principal, _admitted, self) => {
      const harness = self.registry(SessionHarness),
        settings = self.registry(SessionSettings);
      return {
        read: async ({ period, main }, ctx) => {
          const opened = await until(harness, (h) => h !== undefined, ctx);
          const known = await until(settings, (v) => v !== undefined, ctx);
          if (
            !opened ||
            opened.closing ||
            !known?.known ||
            known.ended ||
            main !== known.main
          )
            throw Error("Unavailable");
          const conv = await opened.durable.conversation(
            conversationId(main),
            ctx,
          );
          if (!conv) throw Error("Unavailable");
          const page = await conv.entries(
            { order: "descending" },
            250,
            undefined,
            ctx,
          );
          const active = settings.value;
          if (
            !active?.known ||
            active.ended ||
            active.main !== main ||
            opened.closing
          )
            throw Error("Session changed");
          return summarize(
            page.items,
            page.next !== undefined,
            period,
            Date.now(),
          );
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
