import { access, requireAccess } from "./availability.ts";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { offerTasks } from "./attention.ts";
import { contribute, untilAborted } from "@earendil-works/pi-roam/v1";
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Availability, Board, state, empty } from "./contract.ts";
import { change } from "./core.ts";
import { tasks, prefProgress } from "./plugin.ts";
const Checkpoint = tasks.thingValue(Board, "checkpoint", {
  version: 1,
  schema: state,
  empty,
});
export default defineFacet((host, facet) => {
  facet.contribute(Preferences, [prefProgress]);
  contribute(host, tasks.id("attention"), (self) =>
    self.onLive(async (ctx) => {
      const stop = offerTasks();
      try {
        await untilAborted(ctx);
      } finally {
        stop();
      }
    }),
  );
  thingServer(host, Availability, { implement: () => ({}) });
  thingServer(host, Board, {
    making: ({ workspace }, ctx) => requireAccess(workspace, ctx),
    values: [Checkpoint],
    implement: ({ self, thing, workspace, caller }) => {
      const allowed = access(self, workspace, caller);
      const store = Checkpoint.at(self, thing);
      return {
        plan: () =>
          self.derive([allowed, store.value], ([on, plan]) =>
            on ? plan : empty,
          ),
        change: async (input, ctx) => {
          await requireAccess(workspace, ctx);
          let answer: ReturnType<typeof change>;
          await store.update((current) => {
            answer = change({ ...current, steps: [...current.steps] }, input);
            return answer.plan;
          }, ctx);
          return answer!;
        },
      };
    },
  });
});
