import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Board, state, empty } from "./contract.ts";
import { change } from "./core.ts";
import { tasks } from "./plugin.ts";
const Checkpoint = tasks.thingValue(Board, "checkpoint", {
  version: 1,
  schema: state,
  empty,
});
export default defineFacet((host) => {
  thingServer(host, Board, {
    values: [Checkpoint],
    implement: ({ self, thing }) => {
      const store = Checkpoint.at(self, thing);
      return {
        plan: () => store.value,
        change: async (input, ctx) => {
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
