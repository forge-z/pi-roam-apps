import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";

const hooks = registerHooks({
  load(url, ctx, next) {
    if (url === new URL("./web.module.css", import.meta.url).href)
      return {
        format: "module",
        shortCircuit: true,
        source: "export default {}",
      };
    if (url !== new URL("./panel.tsx", import.meta.url).href)
      return next(url, ctx);
    const source = transformSync(readFileSync(new URL(url), "utf8"), {
      loader: "tsx",
      jsx: "automatic",
      format: "esm",
    }).code;
    return { format: "module", shortCircuit: true, source };
  },
});
const { Results } = await import("./panel.tsx");
hooks.deregister();

test("titles are text, with only fixed GitHub item links and visible partial status", () => {
  const item = {
    number: 11,
    title: '<a href="//example.invalid">bad</a>',
    updated: 1000,
    kind: "Issue",
    draft: false,
    html_url: "https://example.invalid",
  };
  const report = {
    name: "sample/project",
    items: [item, { ...item, number: 12, kind: "PR", draft: true }],
    checked: 2000,
    more: true,
  };
  const html = renderToStaticMarkup(Results({ report }));
  assert.match(html, /Showing only/);
  assert.match(html, /&lt;a/);
  assert.match(html, /Draft PR #12/);
  assert.equal((html.match(/<a /g) ?? []).length, 2);
  for (const path of ["pull/12", "issues/11"])
    assert.ok(
      html.includes(`href="https://github.com/sample/project/${path}"`),
    );
  assert.match(html, /noopener noreferrer/);
  assert.equal(Results({ report: { ...report, name: "../bad" } }), null);
});
