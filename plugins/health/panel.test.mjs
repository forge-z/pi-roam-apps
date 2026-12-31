import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { transformSync } from "esbuild";
import { empty, update, windowMs } from "./core.ts";

// Exercise the actual JSX with Pi's React versions, without a browser or a live Pi.
const hooks = registerHooks({
  load(url, context, next) {
    if (url === new URL("./web.module.css", import.meta.url).href)
      return {
        format: "module",
        shortCircuit: true,
        source: "export default {}",
      };
    if (url !== new URL("./editor.tsx", import.meta.url).href)
      return next(url, context);
    const source = transformSync(readFileSync(new URL(url), "utf8"), {
      loader: "tsx",
      jsx: "automatic",
      format: "esm",
    }).code;
    return { format: "module", shortCircuit: true, source };
  },
});
const { PanelView, ResourceView } = await import("./editor.tsx");
hooks.deregister();

const now = 1_000_000;
const event = { source: "read", at: now, failed: true };
const data = update(empty(), {
  events: [event, event],
  now,
  gap: false,
  skipped: 0,
});
const running = { state: "running", now, data };
function panel(view, options = {}) {
  const actions = [];
  const tree = PanelView({
    age: 0,
    view,
    request: (action) => actions.push(action),
    ...options,
  });
  return { actions, ...render(tree) };
}
function render(tree) {
  const buttons = new Map();
  function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node?.props) return;
    if (node.type === "button" && !node.props.disabled)
      buttons.set(node.props.children, node.props.onClick);
    walk(node.props.children);
  }
  walk(tree);
  return { html: renderToStaticMarkup(tree), buttons };
}

test("resource checks are manual, independent, and display partial results as text", () => {
  const calls = [];
  const resources = () => calls.push("check");
  for (const view of [running, { state: "off", now }]) {
    const { html, buttons } = panel(view, { resources });
    assert.match(html, /Check resources/);
    buttons.get("Refresh")();
  }
  assert.doesNotMatch(
    panel(undefined, { resources, error: true }).html,
    /Check resources/,
  );
  assert.deepEqual(calls, []);
  const check = (result) =>
    render(
      ResourceView({
        result,
        check: resources,
        clear: () => calls.push("clear"),
      }),
    );
  assert.equal(check("pending").buttons.size, 0);
  assert.match(check("failed").html, /Snapshot unavailable/);
  check().buttons.get("Check resources")();
  const { html, buttons } = check({ at: now, cpu: 0, ram: 83 });
  assert.match(
    html,
    /CPU busy.*0%.*RAM in use.*83%.*System disk used.*Unavailable/,
  );
  assert.equal(html.match(/<meter/g).length, 2);
  buttons.get("Clear snapshot")();
  assert.deepEqual(calls, ["check", "clear"]);
});

test("distinct consent, panel and snapshot controls; rendering alone sends no action", () => {
  const off = panel({ state: "off", now });
  assert.deepEqual(off.actions, []);
  assert.match(off.html, /even with the panel closed/);
  assert.match(off.html, /30 transitions in local server memory/);
  off.buttons.get("Start observing")();
  off.buttons.get("Refresh")();
  off.buttons.get("Start continuous monitoring")();
  assert.deepEqual(off.actions, ["begin", "status", "start"]);
  const on = panel(running);
  assert.match(on.html, /Checks continue/);
  assert.match(on.html, /Repeated errors/);
  assert.doesNotMatch(on.html, /Start continuous/);
  on.buttons.get("Refresh")();
  on.buttons.get("Stop & clear")();
  assert.deepEqual(on.actions, ["status", "stop"]);
  const local = panel({ ...running, state: "panel" });
  local.buttons.get("Refresh")();
  assert.deepEqual(local.actions, ["sample"]);
  assert.match(local.html, /Closing this panel clears/);
});

test("unknown liveness and expired evidence never appear healthy; delayed history stays historical", () => {
  for (const [view, age] of [
    [{ ...running, now: now + 61_000 }, 0],
    [running, 61_000],
    [running, -1],
    [{ ...running, now: now - 1 }, 0],
  ]) {
    const { html } = panel(view, { age });
    assert.match(html, /Update delayed/);
    assert.match(html, /Incident/);
    assert.doesNotMatch(html, /Repeated errors|Success observed|Recovery/);
    assert.equal(html.match(/>Unknown</g).length, 5);
  }
  const later = now + windowMs + 1;
  const { html } = panel({
    state: "running",
    now: later,
    data: { ...data, now: later },
  });
  assert.doesNotMatch(html, /Update delayed|Repeated errors/);
  assert.equal(html.match(/>Unknown</g).length, 5);
});

test("denial, starting, capacity, and pending read states are explicit and safe", () => {
  const denied = panel(undefined, { error: true });
  assert.match(denied.html, /Monitoring status unknown/);
  assert.deepEqual([...denied.buttons.keys()], ["Refresh"]);
  assert.match(
    panel({ state: "starting", now }).html,
    /Current status unknown/,
  );
  assert.match(panel({ state: "full", now }).html, /already monitored/);
  assert.equal(panel({ state: "off", now }, { busy: "start" }).buttons.size, 0);
  assert.deepEqual(
    [...panel(running, { busy: "status" }).buttons.keys()],
    ["Stop & clear"],
  );
});
