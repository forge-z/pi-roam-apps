import {
  plugin,
  defineFacet,
  obj,
  editor,
  str,
} from "@earendil-works/pi-roam/v1";
import {
  thingHarness,
  defineTool,
  answered,
} from "@earendil-works/pi-roam/v1/worker/harness";
const mock = plugin("fixture.cron").thing("tools", {
  version: 1,
  make: { atLeast: editor },
  input: obj({}),
  state: {},
  methods: {},
  ticks: {},
});
export default defineFacet((_, self) =>
  thingHarness(self, mock, () => ({
    tools: [
      {
        ...defineTool({
          name: "mcp__fixture__lookup",
          description: "Local test fixture",
          parameters: obj({}),
          structuredOutputSchema: obj({ value: str() }),
          execute: async () => answered({ value: "mock-tool-answer" }),
        }),
        namespace: {
          name: "mcp__fixture",
          description: "Local simulation",
          instructions: "",
        },
      },
    ],
  })),
);
