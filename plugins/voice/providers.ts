import { LIVE, liveSession } from "./live.ts";
import { WebSocket } from "@earendil-works/pi-roam/v1/server";
import type { Command } from "./contract.ts";
type Provider = Command["provider"];
const models = {
  OpenAI: ["gpt-live-transcribe", "gpt-realtime-whisper", LIVE],
  Mistral: ["voxtral-mini-transcribe-realtime-3"],
};
export async function catalog(p: Provider, key: string, http = fetch) {
  if (!/^[a-zA-Z0-9_.:-]{12,512}$/.test(key)) throw Error();
  const base =
    p === "OpenAI" ? "https://api.openai.com" : "https://api.mistral.ai";
  const response = await http(base + "/v1/models", {
    headers: { Authorization: "Bearer " + key },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok || !response.body) throw Error();
  let body = "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      body += decoder.decode(r.value, { stream: true });
      if (body.length > 2000000) throw Error();
    }
  } finally {
    await reader.cancel();
  }
  const ids = new Set(
    JSON.parse(body + decoder.decode()).data.map(
      (row: { id?: unknown }) => row?.id,
    ),
  );
  return models[p].filter((m) => ids.has(m));
}
export function stream(
  provider: Provider,
  model: string,
  key: string,
  Socket = WebSocket,
) {
  if (!models[provider].includes(model)) throw Error();
  if (model === LIVE) return liveSession(key, undefined, Socket);
  const open = provider === "OpenAI";
  const socket = new Socket(
    open
      ? "wss://api.openai.com/v1/realtime?intent=transcription"
      : "wss://api.mistral.ai/v1/audio/transcriptions/realtime?model=" + model,
    {
      headers: { Authorization: "Bearer " + key },
      handshakeTimeout: 8000,
      maxPayload: 256000,
      perMessageDeflate: false,
      followRedirects: false,
    },
  );
  let state = "new",
    partial = "",
    item = "",
    size = 0;
  const ready = Promise.withResolvers<boolean>(),
    final = Promise.withResolvers<string>();
  const deadline = setTimeout(close, 10000);
  function close() {
    clearTimeout(deadline);
    if (state === "closed") return;
    state = "closed";
    ready.resolve(false);
    final.resolve("");
    socket.terminate();
  }
  function send(value: object) {
    socket.send(JSON.stringify(value));
  }
  socket.on("error", close);
  socket.on("close", close);
  socket.on("message", (raw: { toString(): string }) => {
    try {
      const e = JSON.parse(raw.toString());
      if (e.type === "error" || e.type?.endsWith(".failed")) return close();
      if (e.type === "session.created" && state === "new") {
        state = "setup";
        send({
          type: "session.update",
          session: open
            ? {
                type: "transcription",
                audio: {
                  input: {
                    format: { type: "audio/pcm", rate: 24000 },
                    transcription: { model },
                    turn_detection: null,
                  },
                },
              }
            : { audio_format: { encoding: "pcm_s16le", sample_rate: 24000 } },
        });
        return;
      }
      if (e.type === "session.updated" && state === "setup") {
        if (
          open &&
          (e.session?.type !== "transcription" ||
            e.session.audio?.input?.transcription?.model !== model ||
            e.session.audio.input.turn_detection != null)
        )
          return close();
        if (!open && e.session?.audio_format?.sample_rate !== 24000)
          return close();
        clearTimeout(deadline);
        state = "ready";
        ready.resolve(true);
        return;
      }
      if (
        e.type ===
        (open
          ? "conversation.item.input_audio_transcription.delta"
          : "transcription.text.delta")
      ) {
        const text = open ? e.delta : e.text;
        if (typeof text === "string") partial = (partial + text).slice(0, 4000);
      }
      if (state !== "ending") return;
      if (open && e.type === "input_audio_buffer.committed") {
        if (item || !e.item_id) return close();
        item = e.item_id;
      }
      if (
        e.type ===
        (open
          ? "conversation.item.input_audio_transcription.completed"
          : "transcription.done")
      ) {
        if (open && (!item || e.item_id !== item || e.content_index !== 0))
          return close();
        const result = open ? e.transcript : e.text;
        if (typeof result === "string" && result.length <= 4000)
          final.resolve(result.trim());
        close();
      }
    } catch {
      close();
    }
  });
  return {
    close,
    ready: ready.promise,
    append(data: string) {
      if (
        state !== "ready" ||
        data.length > 32768 ||
        !data ||
        socket.bufferedAmount > 192000
      )
        throw Error();
      const chunk = Buffer.from(data, "base64");
      size += chunk.length;
      if (
        chunk.length % 2 ||
        chunk.toString("base64") !== data ||
        size > 48000 * 60
      )
        throw Error();
      send({
        type: open ? "input_audio_buffer.append" : "input_audio.append",
        audio: data,
      });
      return partial;
    },
    async finish() {
      if (state !== "ready" || size < 4800) throw Error();
      state = "ending";
      send({ type: open ? "input_audio_buffer.commit" : "input_audio.end" });
      const timer = setTimeout(close, 12000);
      try {
        return await final.promise;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
