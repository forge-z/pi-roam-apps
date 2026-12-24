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
import { channel } from "node:diagnostics_channel";
test("Dream: explicit book-level opt-in, scheduled refresh and clean opt-out", async (t) => {
  const k = await kindServer(
    {
      name: memory.name,
      root: fileURLToPath(new URL("./", import.meta.url)),
      server,
    },
    Book,
    context,
  );
  t.after(() => k.close());
  const who = await k.person("Editor");
  const book = await k.thingIn(k.pi);
  const bus = channel("forge.scheduler.maintenance.v1");
  const time = Date.parse("2026-01-02T06:00:00Z");
  await k.holding(who, k.pi, book, async (ref, ctx) => {
    assert.equal(ref.dream.value, "");
    assert.equal(await ref.reviewBook({ action: "run" }, ctx), "off");
    const clock = t.mock.method(Date, "now", () => time - 60000);
    try {
      assert.equal(await ref.reviewBook({ action: "enable" }, ctx), "reviewed");
      await until(ref.dream, (v) => !!v, within("opt in", ctx));
      assert.equal(JSON.parse(ref.dream.value).notes, 0);
      await ref.change(
        {
          key: "sample",
          text: "Synthetic retention 10 days",
          source: "manual",
          revision: "first",
          expected: "",
          date: "2025-01-01",
        },
        ctx,
      );
      await until(
        ref.data,
        (v) => v.includes("Synthetic"),
        within("note", ctx),
      );
      await ref.change(
        {
          key: "duration",
          text: "Synthetic retention 20 days",
          source: "manual",
          revision: "second",
          expected: "",
          date: "2025-01-01",
        },
        ctx,
      );
      await until(
        ref.data,
        (v) => v.includes("20 days"),
        within("second note", ctx),
      );
      const before = ref.data.value;
      clock.mock.mockImplementation(() => time);
      bus.publish(null);
      await until(
        ref.dream,
        (v) => v && JSON.parse(v).notes === 2,
        within("nightly", ctx),
      );
      assert.equal(ref.data.value, before);
      assert.equal(JSON.parse(ref.dream.value).at, time);
      assert.equal(JSON.parse(ref.dream.value).conflicts, 1);
      assert.doesNotMatch(ref.dream.value, /Synthetic|retention|duration/);
      clock.mock.mockImplementation(() => time + 3600000);
      bus.publish(null);
      await ref.reviewBook({ action: "disable" }, ctx);
      await until(ref.dream, (v) => !v, within("disabled", ctx));
      assert.equal(ref.data.value, before);
    } finally {
      clock.mock.restore();
    }
  });
  await k.role(k.pi, book, { kind: "person", person: who.person }, "viewer");
  await k.holding(who, k.pi, book, async (ref) => {
    assert.equal(ref.reviewBook, undefined);
    assert.equal(ref.dream.value, "");
  });
});
