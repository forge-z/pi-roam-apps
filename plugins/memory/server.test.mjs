import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  until,
} from "@earendil-works/pi-roam/v1";
import { kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { memory } from "./plugin.ts";
import { Book } from "./contract.ts";
import server from "./server.ts";

test("independent books, persisted updates and read-only access", async (t) => {
  const root = fileURLToPath(new URL("./", import.meta.url));
  const k = await kindServer(
    { name: memory.name, root, server },
    Book,
    context,
  );
  t.after(() => k.close());
  const ann = await k.person("Ann");
  const a = await k.thingIn(k.pi),
    b = await k.thingIn(k.pi);
  const input = {
    key: "test",
    text: "Hello",
    source: "manual",
    date: new Date().toISOString(),
    revision: "one",
    expected: "",
  };
  await k.holding(ann, k.pi, a, async (ref, ctx) => {
    assert.equal(await ref.change(input, ctx), "saved");
    await until(
      ref.data,
      (v) => v.includes("Hello"),
      within("first note", ctx),
    );
    assert.equal(
      await ref.change({ ...input, revision: "two" }, ctx),
      "conflict",
    );
  });
  await k.holding(ann, k.pi, b, async (ref, ctx) => {
    const json = JSON.stringify({
      version: 1,
      notes: [{ key: "test", text: "Hello" }],
    });
    assert.equal(await ref.loadNotes({ json }, ctx), "saved");
    assert.equal(await ref.loadNotes({ json }, ctx), "conflict");
    await until(
      ref.data,
      (v) => v.includes("JSON import"),
      within("import", ctx),
    );
    await ref.change(
      {
        ...input,
        text: "",
        expected: JSON.parse(ref.data.value)[0].revision,
        revision: "removed",
      },
      ctx,
    );
    await ref.change(input, ctx);
    await ref.change({ ...input, key: "alt", revision: "two" }, ctx);
    assert.equal(
      await ref.merge(
        {
          keep: "test",
          drop: "alt",
          keepRevision: "one",
          dropRevision: "two",
          text: "Result",
          revision: "three",
          date: "today",
        },
        ctx,
      ),
      "saved",
    );
    await until(ref.data, (v) => v.includes("Result"), within("merged", ctx));
    assert.equal(JSON.parse(ref.data.value)[0].history[0].text, "Hello");
    await ref.change(
      { ...input, text: "", expected: "three", revision: "four" },
      ctx,
    );
    await until(ref.data, (v) => v === "[]", within("forgotten", ctx));
  });
  await k.holding(ann, k.pi, b, async (ref) =>
    assert.equal(ref.data.value, "[]"),
  );
  await k.role(k.pi, a, { kind: "person", person: ann.person }, "viewer");
  await k.holding(ann, k.pi, a, async (ref) => {
    assert.equal(JSON.parse(ref.data.value)[0].text, "Hello");
    assert.equal(ref.loadNotes, undefined);
    assert.equal(ref.change, undefined);
    assert.equal(ref.merge, undefined);
  });
});
