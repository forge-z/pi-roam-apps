import test from "node:test";
import assert from "node:assert/strict";
import { centered, fit } from "./zoom.ts";

test("local zoom preserves aspect ratio and does not change page coordinates", () => {
	const room = { width: 360, height: 600 };
	assert.deepEqual(fit(1440, 900, room, 1), { inlineSize: 360, blockSize: 225 });
	assert.deepEqual(fit(1440, 900, room, 4), { inlineSize: 1080, blockSize: 675 });
	assert.deepEqual(fit(400, 800, room, 2), { inlineSize: 600, blockSize: 1200 });
	assert.deepEqual(fit(240, 320, room, 0), { inlineSize: 240, blockSize: 320 });
});
test("panning stays centered on zoom, clamps to edges and resets on fit", () => {
	assert.equal(centered(0, 360, 360, 720), 180);
	assert.equal(centered(180, 360, 720, 1080), 360);
	assert.equal(centered(900, 360, 1080, 720), 360);
	assert.equal(centered(180, 360, 720, 360), 0);
	assert.equal(centered(0, 360, 0, 720), 0);
});
