import { privateMessage } from "./fixtures.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  callAnswer,
  testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { session, pollUntilDone } from "./session-fixture.mjs";
import { adapter } from "./pi.ts";
import { step } from "./bridge.ts";
import { followups } from "./follow.ts";

// Offline Pi test host. All conversations use only scripted faux responses.
for (const mode of ["single", "parallel", "repeat", "extra"]) {
  const parallel = mode === "parallel";
  const repeat = mode === "repeat",
    extra = mode === "extra";
  test(
    repeat
      ? "native second assignment to the same fresh child → final synthesis"
      : extra
        ? "native second verified Telegram request while child is working → final synthesis"
        : parallel
          ? "two concurrent native spawns in one script → only last main synthesis"
          : "native spawn → first reply closes pending → verified main completion only",
    { timeout: 45000 },
    async (t) => {
      const { cfg, pi } = await session(
        t,
        "Fixture",
        async ({ server, workspace, by, model }) => {
          const children = [];
          for (const rounds of parallel ? [5, 15] : extra ? [32, 5] : [5]) {
            const child = await testModelProvider(
              server,
              {
                workspace,
                by,
                name: "Child " + rounds,
                script: [
                  ...Array(rounds).fill(
                    callAnswer("codemode", { code: "return 1" }),
                  ),
                  "raw fixture " + rounds,
                  ...(repeat || extra ? ["new child output"] : []),
                ],
              },
              ctx,
            );
            children.push({
              name: "helper-" + rounds,
              task: "fixture",
              model: model(child),
              tools: ["codemode"],
            });
          }
          const review = [
            callAnswer("codemode", {
              code: 'return tools.pi__subagents__tools__send({to:"helper-5",message:"review once more"})',
            }),
            "Reviewing",
          ];
          return [
            callAnswer("codemode", {
              code: `return Promise.all(${JSON.stringify(extra ? children.slice(0, 1) : children)}.map(args => tools.pi__subagents__tools__spawn(args)))`,
            }),
            "Started",
            ...(parallel ? ["Partial answer"] : []),
            ...(repeat ? review : []),
            ...(extra
              ? [
                  callAnswer("codemode", {
                    code: `return tools.pi__subagents__tools__spawn(${JSON.stringify(children[1])})`,
                  }),
                  "Acknowledged",
                  ...review,
                  "Partial answer",
                ]
              : []),
            "Finished by main",
          ];
        },
        { followups: true, followupRounds: repeat || extra },
      );
      let state = { since: 1, offset: 0 };
      const save = async (s) => {
        state = s;
      };
      const sent = [];
      const api = {
        next: async (n) =>
          n
            ? undefined
            : {
                update_id: 9,
                message: privateMessage(10, "Synthetic"),
              },
        peek: async () => [],
        send: async (text) => sent.push(text),
        completion: async (text) => sent.push(text),
      };
      const follow = followups(
        cfg,
        pi,
        api,
        save,
        new AbortController().signal,
        () => true,
        async () => true,
      );
      t.after(follow.cancel);
      const turn = () =>
        step(cfg, state, save, api, pi, Date.now, () => {}, follow);
      await pollUntilDone(await turn(), 200, 30);
      assert.equal(state.pending, undefined);
      assert.deepEqual(sent, ["Started"]);
      if (extra) {
        const next = api.next;
        api.next = async () => ({ ...(await next(0)), update_id: 10 });
        const second = await turn();
        api.next = next;
        await pollUntilDone(second, 200, 30);
        assert.deepEqual(sent, ["Started", "Acknowledged"]);
      }
      for (let i = 0; i < 100 && sent.length < (extra ? 3 : 2); i++) {
        await delay(100);
        await turn();
      }
      assert.deepEqual(
        sent,
        ["Started", ...(extra ? ["Acknowledged"] : []), "Finished by main"],
        JSON.stringify([state.delivery, state.issue?.kind, sent]),
      );
      await turn();
      assert.equal(sent.length, extra ? 3 : 2);
    },
  );
}
// Exercise the server checks independently of the worker: even an apparent
// success from the latter must not cross a changed privacy or plan boundary.
test("revoked grants, changed task plan, workspace, owner or main suppress a verified worker result", async (t) => {
  const { channel } = await import("node:diagnostics_channel");
  const { ThingsList, constant, Workspace, ShareList } =
    await import("@earendil-works/pi-roam/v1");
  const { SessionAccess } = await import("@earendil-works/pi-roam/v1/server");
  const { AgentKind } = await import("@earendil-works/pi-roam/v1/sessions");
  const { Continuation } = await import("./contract.ts");
  const cfg = { session: "session", person: "owner", followups: true };
  const bus = channel("forge.tasks.checklist.v1");
  let revision = 1;
  let boardId = "board";
  const offer = ({ offers }) =>
    offers.push(async (_, root, strict) => {
      assert.equal(root.principal.person, cfg.person);
      assert.equal(strict, true);
      return { id: boardId, revision };
    });
  bus.subscribe(offer);
  t.after(() => bus.unsubscribe(offer));
  const changes = [
    (s) => (s.main = "2"),
    (s) => (s.owner = "guest"),
    (s) => (s.hidden = true),
    (s) => s.ticks.pop(),
    (s) => s.rows.push({ party: { kind: "group" } }),
    (s) => (s.place.parent = "other"),
    (s) => (s.place.private = false),
    (s) => (s.location = "other"),
    () => (boardId += "-other"),
  ];
  const cases = changes.flatMap((change) => [
    ["reply", change],
    ["inline", change],
  ]);
  cases.push(["reply", () => revision++]);
  for (const [kind, change] of cases) {
    const state = {
      main: "1",
      owner: "owner",
      ticks: ["read", "send"],
      rows: [{ owner: true, party: { kind: "person", person: "owner" } }],
      place: {
        workspace: "session",
        present: true,
        parent: "top",
        private: true,
      },
      location: "here",
    };
    const get = async (type) => {
      const ref = { release() {} };
      if (type === ThingsList)
        return {
          ...ref,
          list: constant({
            rows: [{ available: true, letIn: true, hidden: state.hidden }],
          }),
        };
      if (type === Things) return { ...ref, owner: async () => state.owner };
      if (type === SessionAccess)
        return {
          ...ref,
          answer: constant({ ticks: state.ticks, agentThing: "agent" }),
        };
      if (type === ShareList)
        return { ...ref, list: constant({ rows: state.rows }) };
      if (type === Workspace) return { ...ref, info: constant(state.place) };
      if (type === AgentKind.contract)
        return {
          ...ref,
          main: constant(state.main),
          settings: constant({ rows: [] }),
          model: constant(null),
          location: constant(state.location),
        };
      if (type === Continuation)
        return {
          ...ref,
          arm: async () => true,
          check: async () => {
            change(state);
            return { kind, text: "Must stay private" };
          },
        };
      assert.fail("unexpected capability");
    };
    const host = {
      get,
      root: (fn, _, opts) => fn({ ...ctx, get, principal: opts?.principal }),
    };
    const watch = await adapter(host, cfg, ctx).watch({
      conversation: "1",
      tag: "Telegram 123456/1",
    });
    try {
      const result = await watch.check().catch(() => undefined);
      assert.ok(!result || result.kind === "skip", `${kind}: ${change}`);
    } finally {
      watch.close();
    }
  }
});

test(
  "native child note and report in the original run → only the bound synthesis, even after checklist progress",
  { timeout: 45000 },
  async (t) => {
    const { channel } = await import("node:diagnostics_channel");
    let revision = 1;
    const board = channel("forge.tasks.checklist.v1");
    const offer = ({ offers }) =>
      offers.push(async () => ({ id: "board", revision }));
    board.subscribe(offer);
    t.after(() => board.unsubscribe(offer));
    const script = (code) => callAnswer("codemode", { code });
    const { cfg, pi } = await session(
      t,
      "Group",
      async ({ server, workspace, by, model }) => {
        const child = await testModelProvider(
          server,
          {
            workspace,
            by,
            name: "Worker",
            script: [
              script(
                'return tools.pi__subagents__tools__send({to:"main",message:"Private note"})',
              ),
              "Child draft",
            ],
          },
          ctx,
        );
        const args = {
          name: "helper",
          task: "fixture",
          model: model(child),
          tools: ["codemode", "pi__subagents__tools__send"],
        };
        return [
          script(
            `return tools.pi__subagents__tools__spawn(${JSON.stringify(args)})`,
          ),
          ...Array(12).fill(script("return 1")),
          "Main synthesis",
        ];
      },
      { followups: true, followupRounds: true },
    );
    const sent = [];
    let state = { since: 1, offset: 0 };
    const save = async (s) => {
      state = s;
    };
    const api = {
      next: async (n) =>
        n
          ? undefined
          : { update_id: 9, message: privateMessage(10, "Synthetic") },
      peek: async () => [],
      send: async (s) => sent.push("direct: " + s),
      completion: async (s) => sent.push(s),
    };
    const follow = followups(
      cfg,
      pi,
      api,
      save,
      new AbortController().signal,
      () => true,
      async () => true,
    );
    t.after(follow.cancel);
    const turn = () =>
      step(cfg, state, save, api, pi, Date.now, () => {}, follow);
    const pending = await turn();
    revision++;
    await pollUntilDone(pending, 300, 40);
    assert.equal(state.delivery, "superseded");
    assert.deepEqual(sent, []);
    await turn();
    await turn();
    assert.deepEqual(sent, ["Main synthesis"]);
    assert.equal(state.delivery, "follow-up sent");
  },
);
