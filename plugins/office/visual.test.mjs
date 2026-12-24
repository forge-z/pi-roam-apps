import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { render } from "./visual.ts";
import { processDocument } from "./document.ts";
const skip = !process.env.OFFICE_VISUAL_TEST;
test("visual limits and cancellation checked before launch", async () => {
  for (const p of [0, -1, 201, 1.5, NaN])
    await assert.rejects(render("", "xlsx", p));
  await assert.rejects(render("a".repeat(4194305), "docx", 1));
  await assert.rejects(render("", "pptx", 1, AbortSignal.abort()));
});
test(
  "sandbox ignores scripts and external resources, clips large sheets, rejects unavailable pages",
  { skip },
  async (t) => {
    let hits = 0;
    const server = createServer((_, res) => {
      hits++;
      res.end();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());
    const first = `<html><head></head><body><div class="sheet-content" data-sheet="0"><div class="table-wrapper"><table style="width:3000px"><tr><td>Data</td></tr></table></div></div>`;
    const url = `http://127.0.0.1:${server.address().port}/fixture`;
    const sample =
      first +
      `<script>document.body.remove()</script><img src="${url}"><iframe src="${url}"></iframe>`;
    const image = await render(sample, "xlsx", 1);
    assert.equal(image.cropped, true);
    assert.equal(hits, 0);
    assert.equal(image.image.data, (await render(first, "xlsx", 1)).image.data);
    await assert.rejects(render(first, "xlsx", 2));
  },
);
for (const format of ["xlsx", "docx", "pptx"])
  test(
    "validated PNG with no original mutation: " + format,
    { skip },
    async () => {
      const file = "demo." + format;
      const { output } = await processDocument({
        action: "create",
        format,
        changes: ["First", "Second"].map((value, i) => ({
          value,
          ...(format === "xlsx" ? { target: "/Sheet1/B" + (i + 1) } : {}),
        })),
      });
      const before = Buffer.from(output);
      const inspect = (page) =>
        processDocument(
          { action: "inspect", file, format, view: "visual", page },
          output,
        );
      const r = await inspect(1);
      assert.equal(r.image.mimeType, "image/png");
      assert.match(r.image.data, /^iVBORw0KGgo/);
      assert.equal(r.output, undefined);
      assert.equal(r.content, undefined);
      if (format === "pptx") {
        assert.equal(r.pages, 2);
        assert.notEqual((await inspect(2)).image.data, r.image.data);
      }
      assert.deepEqual(before, output);
    },
  );
