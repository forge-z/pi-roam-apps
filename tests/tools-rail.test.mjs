import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { facet } from "./fixtures/web.mjs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Separate facet bundles have no shared module state. Only stub the host's
// session context and icons; render the actual disclosure and Elanor button.
const names = [
  "browser",
  "exa",
  "office",
  "proactive",
  "voice",
  "goals",
  "fallback",
  "stats",
  "skills",
  "health",
  "crm",
  "viewer",
  "images",
];
const fixture =
  "data:text/javascript," +
  encodeURIComponent(`
 export const SessionWorkspace={name:'session'};
 export let kind='session'; export function setKind(value){kind=value}
 export const count={views:0};
 export function usePageView(){ count.views++;return {kind:'app',path:[{kind}]} }
 export const ChevronRightIcon=()=>null,ExpandMoreIcon=()=>null;`);
const { setKind, count } = await import(fixture);
const entries = [];
const reference = readFileSync(
  new URL("../plugins/browser/tools.tsx", import.meta.url),
  "utf8",
);
for (const [i, name] of names.entries()) {
  const root = new URL("../plugins/" + name + "/", import.meta.url);
  const tools = new URL("tools.tsx", root);
  if (name !== "browser")
    assert.equal(readFileSync(tools, "utf8"), reference, name);
  const { tool } = await facet(
    tools,
    fixture,
    (id) =>
      id === "@earendil-works/pi-roam/v1/sessions" ||
      id === "@earendil-works/pi-roam/v1/web",
  );
  assert.match(
    readFileSync(new URL("web.tsx", root), "utf8"),
    new RegExp(`tool\\(\\w+\\.id\\("shortcut"\\), ${3 + i}, `),
  );
  entries.push(
    tool("forge." + name + ".shortcut", i + 3, () => h("a", {}, name)),
  );
}
const search = { part: "search", slot: "header", component: () => "Search" };
function render(members) {
  const model = { sections: [search, ...members] };
  return renderToStaticMarkup(
    h(
      "nav",
      {},
      model.sections.map((e) =>
        h(e.component, { model, key: e.part, root: "sample" }),
      ),
    ),
  );
}

function storage(t, descriptor) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    ...descriptor,
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
}

test("one collapsed disclosure by default even without browser storage", (t) => {
  storage(t, {
    get() {
      throw Error("Disabled");
    },
  });
  const html = render(entries);
  assert.match(html, /Search<button.*aria-expanded="false"/);
  assert.equal(html.match(/<button/g)?.length, 1);
  assert.doesNotMatch(html, /<a>/);
});
test("expanded order, independent bundles, disabled plugins and no unrelated rows", (t) => {
  storage(t, {
    value: {
      getItem(key) {
        assert.equal(key, "forge.rail.tools.open.v1");
        count.reads++;
        return "1";
      },
    },
  });
  t.after(() => setKind("session"));
  for (let mask = 0; mask < 2 ** entries.length; mask++) {
    count.views = count.reads = 0;
    const members = entries.filter((_, i) => mask & (1 << i)),
      html = render(members);
    assert.equal(count.reads, Number(members.length > 0));
    assert.equal(count.views, count.reads);
    const disclosures = Number(members.length > 1);
    assert.equal((html.match(/<button/g) ?? []).length, disclosures);
    assert.equal((html.match(/role="group"/g) ?? []).length, disclosures);
    assert.deepEqual(
      [...html.matchAll(/<a>(.*?)<\/a>/g)].map((m) => m[1]),
      names.filter((_, i) => mask & (1 << i)),
    );
  }
  setKind("other");
  assert.equal(render(entries), "<nav>Search</nav>");
});
