import {
  allow,
  constant,
  defineFacet,
  deny,
  until,
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import type { EntryId } from "@earendil-works/pi-roam/v1/worker";
import {
  SessionHarness,
  SessionSettings,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Gate } from "./contract.ts";
import { limit, project } from "./projection.ts";

export default defineFacet((host) => {
  host.serve(
    Gate,
    (_, _caller, _admitted, self) => {
      const harness = self.registry(SessionHarness),
        settings = self.registry(SessionSettings);
      return {
        scan: async ({ after }, ctx) => {
          const opened = await until(harness, (h) => h !== undefined, ctx);
          const known = await until(settings, (v) => v !== undefined, ctx);
          if (!opened || opened.closing || !known?.known || known.ended)
            throw Error("Unavailable");
          const main = known.main;
          const conv = await opened.durable.conversation(
            conversationId(main),
            ctx,
          );
          if (!conv) throw Error("Unavailable");
          const batch = await conv.commit(async (tx) => {
            const head = Number((await tx.latestEntryId(conv.id)) ?? 0);
            // Establishing a baseline or checking an idle session needs only an ID.
            if (after === undefined || after === head)
              return {
                head,
                now: Date.now(),
                events: [],
                skipped: 0,
                gap: false,
              };
            if (after > head) throw Error("Cursor invalid");
            const page = await tx.scanEntries(
              {
                conversationId: conv.id,
                order: "descending",
                ...(after ? { minEntryId: after as EntryId } : {}),
              },
              limit + 1,
            );
            if (page.items[0]?.id !== head) throw Error("Incomplete scan");
            return project(page.items, after, Date.now());
          }, ctx);
          const current = settings.value;
          if (
            !current?.known ||
            current.ended ||
            current.main !== main ||
            opened.closing
          )
            throw Error("Unavailable");
          return { main, ...batch };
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
