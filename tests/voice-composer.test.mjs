import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import { ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import { NO_THING, ShareList } from "@earendil-works/pi-roam/v1";

// Real React, Elanor and pane token. Supply only the surrounding session's hooks.
const file = new URL("../plugins/voice/microphone.tsx", import.meta.url);
const fixture =
  "data:text/javascript," +
  encodeURIComponent(`
  export const env={};
  export const plugin = name=>env.plugin(name);
  export const useMe = ()=>env.me;
  export const useSessionSide = ()=>env.side;
  export const useMainConversation = ()=>env.main;
  export const useThings = ()=>env.things;
  export const useHeld = (...args)=>env.held(...args);
`);
const { env } = await import(fixture);
env.plugin = plugin;
const hooks = registerHooks({
  resolve(id, ctx, next) {
    if (
      ctx.parentURL === file.href &&
      id.startsWith("@earendil-works/pi-roam/v1/web")
    )
      return { url: fixture, shortCircuit: true };
    return next(id, ctx);
  },
  load(url, ctx, next) {
    if (url !== file.href) return next(url, ctx);
    return {
      shortCircuit: true,
      format: "module",
      source: transformSync(readFileSync(file, "utf8"), {
        loader: "tsx",
        jsx: "automatic",
      }).code,
    };
  },
});
const { Microphone, pane } = await import(file.href).finally(() =>
  hooks.deregister(),
);
const session = "session",
  person = "owner",
  thing = "agent";
const owner = { owner: true, party: { kind: "person", person } };
const local = { party: { kind: "agent", session } };
const where = { session, workspace: session, conversation: ROOT_MAIN };
const props = { where, insert: assert.fail, focus: assert.fail };
const render = (where = props.where) =>
  renderToStaticMarkup(createElement(Microphone, { ...props, where }));
function setup() {
  const opened = [],
    rows = new Map([
      [NO_THING, [owner, local]],
      [thing, [owner]],
    ]);
  Object.assign(env, {
    me: { kind: "person", person, owner: true },
    side: { open: (...args) => opened.push(args) },
    main: { kind: "ready", main: ROOT_MAIN },
    things: { kind: "ready", rows: [{ thing, from: null }] },
    held(type, scope) {
      assert.equal(type, ShareList);
      if (!scope || !rows.has(scope.thing)) return { kind: "loading" };
      assert.equal(scope.workspace, session);
      return {
        kind: "ready",
        held: { data: { list: { rows: rows.get(scope.thing) } } },
      };
    },
  });
  return { opened, rows };
}
test("Open Voice is a non-submit control beside Send, targeting the existing pane only", () => {
  const { opened } = setup();
  const web = readFileSync(new URL("web.tsx", file), "utf8");
  assert.match(
    web,
    /composerPart\(self, \{\s+slot: "controls",[^}]+component: MicShortcut,/,
  );
  assert.match(web, /useDisplay\(prefMic\) === "Show"/);
  assert.match(web, /sidePart\(\{\s+token: pane,/);
  const html = render();
  assert.match(html, /<button\b/);
  assert.match(html, /type="button"/);
  assert.match(html, /aria-label="Open Voice"/);
  assert.match(html, /<svg\b/);
  assert.deepEqual(opened, []);
  // With hook values supplied above, invoke the control's handler without a DOM.
  const child = Microphone(props);
  const control = child.type(child.props);
  control.props.onClick();
  assert.deepEqual(opened, [[pane]]);
  assert.equal(pane.part, "forge.voice.pane");
});
test("no new-session, subagent, other workspace, guest or unsupported host shortcut", () => {
  setup();
  for (const patch of [
    { session: undefined },
    { conversation: undefined },
    { conversation: "child" },
    { workspace: "other" },
  ])
    assert.equal(render({ ...where, ...patch }), "");
  for (const patch of [
    { side: undefined },
    { me: undefined },
    { me: { kind: "person", owner: false } },
    { me: { kind: "agent" } },
    { main: { kind: "loading" } },
    { things: { kind: "ready", rows: [{ thing, from: "elsewhere" }] } },
  ]) {
    setup();
    Object.assign(env, patch);
    assert.equal(render(), "");
  }
});
test("both the session and its own agent must stay private and resolved", () => {
  for (const key of [NO_THING, thing]) {
    const { rows } = setup();
    for (const party of [
      { kind: "person", person: "other" },
      { kind: "group" },
      { kind: "agent", session: "other" },
    ]) {
      rows.set(key, [owner, { party }]);
      assert.equal(render(), "");
    }
    rows.set(key, [local]);
    assert.equal(render(), "");
    rows.delete(key);
    assert.equal(render(), "");
    rows.set(key, [owner]);
    assert.match(render(), /Open Voice/);
  }
});
