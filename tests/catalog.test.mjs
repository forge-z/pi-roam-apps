import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

test("every independent plugin has matching release metadata, local documentation and installation skill", () => {
  const catalogs = ["README.md", "README.pt-BR.md"].map((f) =>
    read(f)
      .split("\n")
      .filter((l) => l.startsWith("| [")),
  );
  const dirs = readdirSync(new URL("plugins/", root), {
    withFileTypes: true,
  }).filter((d) => d.isDirectory());
  const skills = new Set();
  for (const rows of catalogs) assert.equal(rows.length, dirs.length);
  for (const { name } of dirs) {
    const dir = `plugins/${name}/`;
    const manifest = JSON.parse(read(dir + "plugin.json"));
    const pkg = JSON.parse(read(dir + "package.json"));
    assert.equal(pkg.version, manifest.version, dir);
    const pi = pkg.peerDependencies["@earendil-works/pi-roam"];
    assert.equal(pi, "1.12.0", dir);
    assert.equal(pkg.description, manifest.description, dir);
    assert.ok(pkg.keywords.includes("pi-roam-plugin"), dir);
    assert.equal(pkg.devDependencies["@earendil-works/pi-roam"], pi, dir);
    assert.equal(
      JSON.parse(read(dir + "tsconfig.json")).extends,
      "@earendil-works/pi-roam/tsconfig.plugin.json",
      dir,
    );
    for (const file of ["README.md", "README.pt-BR.md", "SKILL.md"]) {
      const versions = read(dir + file).match(/\d+\.\d+\.\d+/g) ?? [];
      assert.ok(
        versions.includes(manifest.version),
        dir + file + ": plugin version",
      );
      assert.ok(versions.includes(pi), dir + file + ": Pi Roam version");
    }
    const skill = read(dir + "SKILL.md").match(
      /^---\r?\nname: ([\w-]+)\r?\ndescription: .+\r?\n---/,
    );
    assert.ok(skill && !skills.has(skill[1]), dir);
    skills.add(skill[1]);
    for (const [i, rows] of catalogs.entries()) {
      const file = i ? "README.pt-BR.md" : "README.md";
      const matches = rows.filter((l) =>
        l.includes(`](${dir}${i ? file : ""})`),
      );
      assert.equal(matches.length, 1, dir);
      const fields = matches[0].split("|").map((t) => t.trim());
      assert.equal(fields[3], manifest.version, dir);
      assert.ok(fields[4].includes("Pi Roam " + pi), dir);
      assert.ok(fields[5].includes(`](${dir}SKILL.md)`), dir);
    }
  }
});
