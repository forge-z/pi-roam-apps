import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { catalog, stream } from "./providers.ts";
import { encoder } from "./audio.ts";
const live = "gpt-live-transcribe",
  other = "voxtral-mini-transcribe-realtime-3",
  key = "synthetic-fixture";
test("authenticated provider-specific allowlist, no fallback or arbitrary endpoints", async () => {
  const get = async (url, r) => {
    assert.ok(
      [
        "https://api.openai.com/v1/models",
        "https://api.mistral.ai/v1/models",
      ].includes(url),
    );
    assert.equal(r.redirect, "error");
    assert.equal(r.headers.Authorization, "Bearer " + key);
    return Response.json({
      data: [
        live,
        live,
        other,
        "gpt-transcribe",
        "gpt-live-1.2",
        "gpt-realtime-whisper",
        "text-only",
        "tts",
      ].map((id) => ({ id })),
    });
  };
  assert.deepEqual(await catalog("OpenAI", key, get), [
    live,
    "gpt-realtime-whisper",
    "gpt-live-1.2",
  ]);
  assert.deepEqual(await catalog("Mistral", key, get), [other]);
  await assert.rejects(catalog("Mistral", "", get));
  await assert.rejects(
    catalog("OpenAI", key, async () => new Response("", { status: 403 })),
  );
  assert.throws(() => stream("OpenAI", other, key));
});
class Socket extends EventEmitter {
  static last;
  sent = [];
  constructor(url, options) {
    super();
    Socket.last = this;
    assert.equal(options.followRedirects, false);
    assert.equal(options.headers.Authorization, "Bearer " + key);
  }
  send(data) {
    this.sent.push(JSON.parse(data));
  }
  in(type, params = {}) {
    this.emit("message", JSON.stringify({ type, ...params }));
  }
  terminate() {
    this.ended = true;
  }
}
for (const [provider, model] of [
  ["OpenAI", live],
  ["Mistral", other],
])
  test(
    provider + " only streams audio; manual finish and no generation",
    async () => {
      const a = stream(provider, model, key, Socket),
        s = Socket.last;
      const open = provider === "OpenAI";
      s.in("session.created");
      const { session } = s.sent[0];
      if (open) assert.equal(session.type, "transcription");
      s.in("session.updated", { session });
      assert.equal(await a.ready, true);
      assert.throws(() => a.append("bad"));
      s.in(
        open
          ? "conversation.item.input_audio_transcription.delta"
          : "transcription.text.delta",
        { delta: "part", text: "part" },
      );
      assert.equal(a.append(Buffer.alloc(9600).toString("base64")), "part");
      const done = a.finish();
      assert.deepEqual(
        s.sent.map((e) => e.type),
        [
          "session.update",
          open ? "input_audio_buffer.append" : "input_audio.append",
          open ? "input_audio_buffer.commit" : "input_audio.end",
        ],
      );
      if (open) s.in("input_audio_buffer.committed", { item_id: "first" });
      s.in(
        open
          ? "conversation.item.input_audio_transcription.completed"
          : "transcription.done",
        { item_id: "first", content_index: 0, transcript: "end", text: "end" },
      );
      assert.equal(await done, "end");
      assert.ok(s.ended);
    },
  );
test("reject mismatched receipts and unexpected sessions", async () => {
  let a = stream("OpenAI", live, key, Socket),
    s = Socket.last;
  s.in("session.created");
  s.in("session.updated", { session: { type: "realtime" } });
  assert.equal(await a.ready, false);
  a = stream("OpenAI", live, key, Socket);
  s = Socket.last;
  s.in("session.created");
  s.in("session.updated", { session: s.sent[0].session });
  await a.ready;
  a.append(Buffer.alloc(8000).toString("base64"));
  const done = a.finish();
  s.in("input_audio_buffer.committed", { item_id: "a" });
  s.in("conversation.item.input_audio_transcription.completed", {
    item_id: "b",
    content_index: 0,
    transcript: "wrong",
  });
  assert.equal(await done, "");
});
test("one second of fragmented microphone audio becomes 24k PCM16 samples", () => {
  for (const rate of [44100, 48000]) {
    const encode = encoder(rate);
    let bytes = 0;
    for (let i = 0; i < rate; i += 2048)
      bytes += Buffer.from(
        encode(new Float32Array(Math.min(rate - i, 2048))),
        "base64",
      ).length;
    assert.equal(bytes, 48000);
  }
});
import { detector } from "./audio.ts";
test("silence and clicks time out; a pause after speech ends the turn", () => {
  const samples = (n, x) => new Float32Array(n).fill(x);
  const quiet = detector(1000);
  assert.equal(quiet(samples(100, 1)), "listen");
  assert.equal(quiet(samples(12000, 0)), "idle");
  const sentence = detector(1000);
  assert.equal(sentence(samples(500, 0.1)), "listen");
  assert.equal(sentence(samples(1100, 0)), "listen");
  assert.equal(sentence(samples(400, 0)), "end");
});
