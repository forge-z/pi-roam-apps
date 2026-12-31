import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { Availability } from "./plugin.ts";

// Exercise Pi's actual side part and rail entry, stubbing the live session hooks.
const here = new URL("./", import.meta.url);
const web = "@earendil-works/pi-roam/v1/web";
const fixture =
  "data:text/javascript," +
  encodeURIComponent(`
export * from ${JSON.stringify(import.meta.resolve(web))};
export const env={};
export const useThings=(workspace,{kind})=>{env.query=[workspace,kind.name]; return env.list};
export const useCommand=(_,run)=>{env.run=run};
export const useLinks=()=>({open(){}});
`);
const { env } = await import(fixture);
const hooks = registerHooks({
  resolve(id, context, next) {
    if (context.parentURL === new URL("web.tsx", here).href && id === web)
      return { shortCircuit: true, url: fixture };
    return next(id, context);
  },
  load(url, context, next) {
    if (!url.startsWith(here.href)) return next(url, context);
    if (url.endsWith(".css"))
      return {
        shortCircuit: true,
        format: "module",
        source: "export default {}",
      };
    if (!url.endsWith(".tsx")) return next(url, context);
    const { code } = transformSync(readFileSync(new URL(url), "utf8"), {
      loader: "tsx",
      jsx: "automatic",
      format: "esm",
    });
    return { shortCircuit: true, format: "module", source: code };
  },
});
const registry = new Map();
try {
  const facet = await import("./web.tsx");
  facet.default.setup(
    {},
    {
      contribute(key, items) {
        registry.set(key.name, items);
      },
    },
  );
} finally {
  hooks.deregister();
}
const [pane] = registry.get(SessionParts.name);
const [rail] = registry.get(CodingRailSections.name);
const props = { session: "sample", focus: { kind: "workspace" }, piece: [] };
const render = (component) =>
  renderToStaticMarkup(createElement(component, props));
const ready = (change = {}) => ({
  kind: "ready",
  rows: [
    { available: true, letIn: true, hidden: false, blocked: false, ...change },
  ],
});

test("viewer, shortcut and command close together if the native row becomes unavailable", () => {
  for (const list of [
    { kind: "loading" },
    { kind: "unavailable" },
    { kind: "ready", rows: [] },
    ready({ available: false }),
    ready({ letIn: false }),
    ready({ hidden: true }),
    ready({ blocked: true }),
  ]) {
    env.list = list;
    assert.equal(render(pane.component), "");
    assert.equal(render(rail.forgeToolV1), "");
    render(pane.commands);
    assert.equal(env.run, undefined);
    assert.deepEqual(env.query, [props.session, Availability.name]);
  }
});
test("enabled viewer offers a local picker, named keyboard canvas and touch controls", () => {
  env.list = ready();
  assert.match(render(rail.forgeToolV1), /Viewer/);
  render(pane.commands);
  assert.equal(typeof env.run, "function");
  const html = render(pane.component);
  assert.match(html, /<canvas[^>]+tabindex="0"[^>]+aria-label=/i);
  assert.match(html, /type="file"[^>]+accept="\.stl,\.obj,\.step,\.stp"/);
  assert.match(html, /Example ring/);
  for (const action of [
    "Rotate left",
    "Rotate up",
    "Zoom in",
    "Zoom out",
    "Reset",
    "Top",
  ])
    assert.ok(html.includes(action));
  assert.doesNotMatch(html, /<(?:iframe|form|object|script|svg)\b/i);
});
