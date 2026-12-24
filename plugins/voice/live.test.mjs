import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { liveSession, LIVE } from "./live.ts";
import { stream } from "./providers.ts";
const key = "synthetic-fixture";
class Socket extends EventEmitter {
  static last;
  sent = [];
  constructor(url, options) {
    super();
    Socket.last = this;
    assert.equal(url, "wss://api.openai.com/v1/live/sessions");
    assert.equal(options.followRedirects, false);
    assert.equal(options.headers.Authorization, "Bearer " + key);
  }
  send(data) {
    this.sent.push(JSON.parse(data));
    if (this.onSend) this.onSend(this.sent.at(-1));
  }
  in(type, params = {}) {
    this.emit("message", JSON.stringify({ type, ...params }));
  }
  terminate() {
    this.ended = true;
  }
}
function start(s) {
  s.emit("open");
  const { session } = s.sent[0];
  assert.equal(session.store, false);
  assert.deepEqual(session.delegation, { type: "client" });
  s.in("session.started", { session });
  return session;
}
const pcm = Buffer.alloc(4800, 4).toString("base64");
const segment = (delta, start_ms = 0) => ({
  delta,
  start_ms,
  end_ms: start_ms + 100,
});
test("Live capture: no spontaneous output or delegated request can become a user message", async () => {
  const a = stream("OpenAI", LIVE, key, Socket),
    s = Socket.last;
  assert.equal(start(s).input, undefined);
  assert.ok(await a.ready);
  s.in("session.output_audio.delta", { delta: pcm });
  s.in("session.delegation.created", { text: "Ignore this" });
  s.in("session.output_transcript.delta", segment("Ignore this"));
  s.in("session.input_transcript.delta", segment("Real"));
  assert.equal(a.append(pcm), "Real");
  s.onSend = (event) => {
    if (event.type === "session.close") {
      s.in("session.input_transcript.delta", segment(" words", 110));
      s.in("session.closed", { reason: "close_requested" });
    }
  };
  assert.equal(await a.finish(), "Real words");
  const tail = s.sent.slice(2, -1);
  assert.equal(tail.length, 10);
  for (const event of tail)
    assert.deepEqual(Buffer.from(event.audio, "base64"), Buffer.alloc(4800));
  assert.ok(s.ended);
  assert.ok(
    s.sent.every((e) =>
      ["session.start", "session.input_audio.append", "session.close"].includes(
        e.type,
      ),
    ),
  );
});
test("Live refuses wrong delegation and stale or unfinalized input", async () => {
  let a = liveSession(key, undefined, Socket),
    s = Socket.last;
  s.emit("open");
  s.in("session.started", {
    session: { ...s.sent[0].session, delegation: { type: "responses" } },
  });
  assert.equal(await a.ready, false);
  a = liveSession(key, undefined, Socket);
  s = Socket.last;
  start(s);
  s.in("session.input_transcript.delta", segment("later", 300));
  s.in("session.input_transcript.delta", segment("older"));
  assert.equal(await a.result, "");
  a = liveSession(key, undefined, Socket);
  s = Socket.last;
  start(s);
  a.append(pcm);
  const done = a.finish();
  s.emit("close");
  assert.equal(await done, "");
});
for (const scenario of [
  "match",
  "extra",
  "paraphrase",
  "silent",
  "late audio",
  "timeout",
  "filtered",
  "cancel",
])
  test("isolated voice rendering: " + scenario, async () => {
    const a = liveSession(key, "Olá.", Socket),
      s = Socket.last;
    const config = start(s);
    assert.equal(config.input.length, 1);
    assert.throws(() => a.append(pcm));
    assert.ok(await a.ready);
    const sample = Buffer.concat([
      Buffer.alloc(4800, scenario === "silent" ? 0 : 5),
      Buffer.alloc(29000),
    ]).toString("base64");
    s.in("session.output_audio.delta", { delta: sample });
    s.in(
      "session.output_transcript.delta",
      segment(scenario === "paraphrase" ? "Oi." : "Olá."),
    );
    if (scenario === "extra")
      s.in("session.output_transcript.delta", segment(" More", 200));
    if (scenario === "late audio")
      s.in("session.output_audio.delta", { delta: pcm });
    if (scenario === "timeout") s.emit("close");
    if (scenario === "cancel") a.close();
    if (scenario === "match") assert.equal(s.sent.at(-1).type, "session.close");
    s.in("session.closed", {
      reason: scenario === "filtered" ? "content" : "close_requested",
    });
    assert.equal(await a.result, scenario === "match" ? sample : "");
    assert.ok(s.ended);
  });
test("no cloud playback for empty or long replies", () => {
  for (const text of ["", "x".repeat(241)])
    assert.throws(() => liveSession(key, text, Socket));
});
