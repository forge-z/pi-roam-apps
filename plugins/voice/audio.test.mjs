import test from "node:test";
import assert from "node:assert/strict";
import { player, microphone } from "./audio.ts";
// Inert Web Audio doubles, no audio device or provider.
function setup(t) {
  const old = globalThis.AudioContext;
  t.after(() => {
    if (old) globalThis.AudioContext = old;
    else delete globalThis.AudioContext;
  });
  const gate = Promise.withResolvers();
  let starts = 0,
    ctx;
  globalThis.AudioContext = class {
    state = "suspended";
    constructor() {
      ctx = this;
    }
    resume() {
      return gate.promise.then(() => {
        if (this.state !== "closed") this.state = "running";
      });
    }
    async close() {
      this.state = "closed";
    }
    createBuffer() {
      return { getChannelData: () => [] };
    }
    createBufferSource() {
      return (this.src = {
        start() {
          starts++;
        },
        stop() {},
        disconnect() {},
        connect() {},
      });
    }
  };
  const output = player();
  return { gate, output, ctx, starts: () => starts };
}
test("does not reject a still-resuming mobile context; ends once and reuses it", async (t) => {
  const { gate, output, ctx, starts } = setup(t);
  let done = 0;
  const play = () => output.play("AAA=", () => done++, assert.fail);
  const first = play();
  assert.equal(starts(), 0);
  gate.resolve();
  await first;
  assert.equal(starts(), 1);
  ctx.src.onended();
  assert.equal(done, 1);
  assert.equal(ctx.src.onended, null);
  ctx.state = "suspended";
  await play();
  assert.equal(starts(), 2);
  output.close();
  assert.equal(done, 1);
  assert.equal(ctx.src.onended, null);
});
test("closed context never starts a delayed clip; no stale continuation", async (t) => {
  const { gate, output, starts } = setup(t);
  const result = output.play("AAA=", assert.fail, assert.fail);
  output.close();
  gate.resolve();
  await assert.rejects(result);
  assert.equal(starts(), 0);
});
test("blocked resume and missing playback end are bounded", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { gate, output, ctx } = setup(t);
  const blocked = assert.rejects(output.play("AAA=", assert.fail, assert.fail));
  t.mock.timers.tick(3000);
  await blocked;
  gate.resolve();
  let failed = 0;
  await output.play("AAA=", assert.fail, () => failed++);
  t.mock.timers.tick(4000);
  assert.equal(failed, 1);
  assert.equal(ctx.src.onended, null);
  output.close();
});
test("rejects malformed, empty or oversized clips", async (t) => {
  const { output, gate, starts } = setup(t);
  gate.resolve();
  for (const clip of ["", "AA==", "!", "AAAA".repeat(240001)])
    await assert.rejects(output.play(clip, assert.fail, assert.fail));
  assert.equal(starts(), 0);
  output.close();
});
test("disposal releases late microphone grants without closing shared playback", async (t) => {
  const { output, gate, ctx } = setup(t);
  const grant = Promise.withResolvers();
  const prior = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia: () => grant.promise },
    configurable: true,
  });
  t.after(() => {
    if (prior) Object.defineProperty(navigator, "mediaDevices", prior);
    else delete navigator.mediaDevices;
  });
  gate.resolve();
  const mic = microphone(output.context),
    ready = mic.prepare();
  mic.stop();
  let stopped = false;
  grant.resolve({
    getTracks: () => [
      {
        stop() {
          stopped = true;
        },
      },
    ],
  });
  await assert.rejects(ready);
  assert.equal(stopped, true);
  assert.equal(ctx.state, "running");
  output.close();
});
