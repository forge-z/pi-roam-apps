import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx, until } from "@earendil-works/pi-roam/v1";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { owner, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import {
  accents,
  Availability,
  prefAccent,
  prefContrast,
  prefLook,
} from "./plugin.ts";

const css = readFileSync(new URL("web.module.css", import.meta.url), "utf8");
const rule = (suffix) => css.split(`:root.clean${suffix} {`)[1].split("}")[0];
function pair(variable, block) {
  const colors = block.match(
    new RegExp(
      `--clean-${variable}: light-dark\\((#[a-f0-9]{6}), (#[a-f0-9]{6})\\)`,
      "i",
    ),
  );
  assert.ok(colors, variable);
  return colors.slice(1);
}
function luminance(rgb) {
  return rgb.reduce((sum, channel, i) => {
    const value = channel / 255;
    const linear =
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][i];
  }, 0);
}
test("both schemes preserve the requested accents and contrast overrides", () => {
  assert.ok(accents.includes("Classic"));
  assert.deepEqual(pair("accent", rule("")), ["#ff8800", "#6f5f96"]);
  const high = rule(".high");
  assert.match(high, /--clean-accent: var\(--clean-ink\)/);
  assert.match(high, /--clean-panel: var\(--clean-canvas\)/);
  assert.match(css, /var\(--clean-accent\) 15%,/);
});

test("preset labels, selection wash and send icon stay readable in both schemes", () => {
  for (const high of [false, true]) {
    const minimum = high ? 7 : 4.5;
    const prefix = high ? ".high" : "";
    const common = rule(prefix);
    for (const mode of [0, 1]) {
      const rgb = (key, block = common) =>
        pair(key, block)
          [mode].slice(1)
          .match(/../g)
          .map((c) => parseInt(c, 16));
      function readable(label, background, check) {
        const a = luminance(label),
          b = luminance(background);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        assert.ok(
          ratio >= minimum,
          `${check}, scheme ${mode}: ${ratio} < ${minimum}`,
        );
      }
      const panel = rgb(high ? "canvas" : "panel");
      readable(rgb("text"), panel, "text on panel");
      readable(rgb("muted"), panel, "muted on panel");
      if (!high) readable(rgb("muted"), rgb("canvas"), "muted on canvas");
      for (const name of accents) {
        const suffix = name === "Classic" ? "" : "." + name.toLowerCase();
        const colors = rule(prefix + suffix);
        const ink = rgb("ink", colors);
        const fill = high ? ink : rgb("accent", colors);
        const wash = fill.map((c, i) => Math.round(0.15 * c + 0.85 * panel[i]));
        readable(ink, wash, `${name} ink on wash`);
        readable(ink, panel, `${name} ink on panel`);
        readable(rgb("on-accent"), fill, `${name} send icon`);
      }
    }
  }
});

test("style rules stay scoped, respect accessibility and never move or hide controls", () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector] of rules.matchAll(/([^{}]+)\{/g)) {
    if (selector.trim().startsWith("@")) continue;
    assert.match(selector.trim(), /^(?::root)?\.clean\b/);
  }
  assert.match(rules, /forced-colors: none/);
  assert.match(rules, /prefers-reduced-motion: no-preference/);
  assert.doesNotMatch(
    rules,
    /!important|\burl\(|@import|\[class|(?:^|[;{])\s*(display|visibility|opacity|position|overflow|pointer-events|z-index|transform|order|height|width|padding|margin|touch-action)\s*:/m,
  );
});

test("an isolated Pi serves the theme without any other catalog plugin", async (t) => {
  const server = await testServer(
    { plugins: [fileURLToPath(new URL(".", import.meta.url))] },
    ctx,
  );
  t.after(() => server.close(ctx));
  const client = await server.client(await owner(server, ctx), ctx);
  await client.root(async (root) => {
    const pref = await root.get(MyPreferences, { key: prefLook.name });
    assert.deepEqual(pref.current.value?.value, {
      base: "Clean",
      overrides: [],
    });
    await pref.set(
      { version: 1, value: { base: "Native", overrides: [] } },
      root,
    );
    await until(
      pref.current,
      (v) => v?.value.base === "Native",
      within("saved", ctx),
    );
    for (const [choice, base, selected] of [
      [prefAccent, "Classic", "Teal"],
      [prefContrast, "Standard", "High"],
    ]) {
      const row = await root.get(MyPreferences, { key: choice.name });
      assert.deepEqual(row.current.value?.value, { base, overrides: [] });
      const choose = (value) =>
        row.set(
          {
            version: 1,
            value: {
              base,
              overrides: [{ workspace: crypto.randomUUID(), value }],
            },
          },
          root,
        );
      await assert.rejects(choose("custom-class"));
      await choose(selected);
      await until(
        row.current,
        (v) => v?.value.overrides[0]?.value === selected,
        within("saved", ctx),
      );
    }
    assert.equal(pref.current.value.value.base, "Native");
    assert.equal(Availability.name, "forge.clean-ui.availability");
  }, ctx);
});
