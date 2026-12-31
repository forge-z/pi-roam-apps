import assert from "node:assert/strict";
import test from "node:test";
import { facet } from "./fixtures/web.mjs";

// Simulate the page host, not the composer. Only our page class may change.
test("Clean UI follows access and preference without replacing any UI slots", async (t) => {
  const stub =
    "data:text/javascript," +
    encodeURIComponent(`
    export const state={};
    export const AutoAwesomeIcon=null,thingPage=()=>{},display=()=>{};
    export const pageHold=(_,component)=>state.render=component;
    export const usePageView=()=>state.page,useDisplay=()=>state.look;
    export const useHeld=(_,key)=>{state.key=key;return state.access};
    export const useLayoutEffect=fn=>{state.clear?.();state.clear=fn()};
    export default {clean:'test-clean'};
  `);
  const { state } = await import(stub);
  const web = await facet(
    new URL("../plugins/clean-ui/web.tsx", import.meta.url),
    stub,
    (id) =>
      [
        "@earendil-works/pi-roam/v1/web",
        "react",
        "./display.tsx",
        "./web.module.css",
      ].includes(id),
  );
  const registry = [];
  web.default.setup(
    {},
    {
      contribute(r) {
        registry.push(r.name);
      },
    },
  );
  assert.equal(registry.length, 1); // translations only; preference and access views stubbed
  const tokens = new Set(["native"]);
  const classList = {
    add: (key) => tokens.add(key),
    remove: (key) => tokens.delete(key),
  };
  assert.equal("document" in globalThis, false);
  globalThis.document = { documentElement: { classList } };
  t.after(() => {
    delete globalThis.document;
  });
  const render = (on) => {
    assert.equal(state.render(), null);
    assert.deepEqual([...tokens], on ? ["native", "test-clean"] : ["native"]);
  };
  state.look = "Clean";
  state.page = { kind: "loading" };
  state.access = { kind: "loading" };
  render(false);
  state.page = {
    kind: "app",
    path: [
      { workspace: "project", present: true },
      { workspace: "chat", present: true },
    ],
  };
  render(false);
  assert.equal(state.key.workspace, "chat");
  const row = { available: true, letIn: true, hidden: false, blocked: null };
  const show = (change) =>
    (state.access = {
      kind: "ready",
      held: { data: { list: { rows: [{ ...row, ...change }] } } },
    });
  show({});
  render(true);
  for (const change of [
    { hidden: true },
    { blocked: "disabled" },
    { available: false },
    { letIn: false },
  ]) {
    show(change);
    render(false);
  }
  show({});
  render(true);
  state.look = "Native";
  render(false);
  assert.equal(state.key, undefined);
  state.look = "Clean";
  state.page = {
    kind: "target",
    path: [{ workspace: "project", present: true }],
  };
  render(true);
  assert.equal(state.key.workspace, "project");
  state.clear();
  assert.deepEqual([...tokens], ["native"]);
});
