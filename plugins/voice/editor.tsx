import { useEffect, useRef, useState } from "react";
import type { Command, State } from "./contract.ts";
import { microphone, player } from "./audio.ts";
import css from "./web.module.css";
type Send = (input: Command) => Promise<State>;
const blank: State = { revision: "", models: [], message: "" };
function localVoice() {
  return window.speechSynthesis
    ?.getVoices()
    .find((v) => v.localService && /^pt[-_]BR$/i.test(v.lang));
}
export function Editor({ send }: { send: Send }) {
  const [provider, choose] = useState<Command["provider"]>("OpenAI"),
    [state, set] = useState(blank),
    [model, pick] = useState(""),
    [stage, status] = useState("Loading"),
    [text, write] = useState(""),
    [error, warn] = useState(""),
    [seconds, time] = useState(0),
    [calling, callMode] = useState(false),
    [speaking, speak] = useState(false),
    [available, voices] = useState(false);
  const [cloud, chooseCloud] = useState(false),
    [clip, keep] = useState(""),
    [turn, number] = useState(0);
  const device = useRef<ReturnType<typeof player> | undefined>(undefined),
    localTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const native = model === "gpt-live-1.2",
    renderRef = useRef<(() => void) | undefined>(undefined),
    [canRender, allowRender] = useState(false);
  const useCloud = native && (!available || cloud);
  const key = useRef<HTMLInputElement>(null),
    run = useRef(0),
    cleanup = useRef<() => void>(() => {}),
    finish = useRef<() => void>(() => {}),
    talk = useRef<SpeechSynthesisUtterance | undefined>(undefined);
  function reset() {
    run.current++;
    clearTimeout(localTimer.current);
    keep("");
    allowRender(false);
    renderRef.current = undefined;
    callMode(false);
    cleanup.current();
    cleanup.current = () => {};
    device.current?.close();
    device.current = undefined;
    const wasTalking = talk.current;
    talk.current = undefined;
    if (wasTalking) window.speechSynthesis?.cancel();
    speak(false);
    status("");
    time(0);
    write("");
  }
  async function settings(action: Command["action"]) {
    reset();
    const n = run.current;
    warn("");
    status("Loading");
    const input = key.current?.value;
    if (key.current) key.current.value = "";
    try {
      const s = await send({
        provider,
        action,
        key: action === "connect" ? input : undefined,
        revision: state.revision,
      });
      if (n !== run.current) return;
      set(s);
      pick(s.models[0] ?? "");
      warn(s.message);
    } catch {
      if (n === run.current) warn("Open Voice in a private owner session.");
    } finally {
      if (n === run.current) status("");
    }
  }
  useEffect(() => {
    set(blank);
    chooseCloud(false);
    pick("");
    void settings("get");
    const hide = () => {
      if (document.hidden) reset();
    };
    const update = () => voices(!!localVoice());
    update();
    window.speechSynthesis?.addEventListener("voiceschanged", update);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", reset);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", reset);
      window.speechSynthesis?.removeEventListener("voiceschanged", update);
      reset();
    };
  }, [provider]);
  function playbackIssue() {
    callMode(false);
    status("Reply");
    speak(false);
    warn(
      "Playback was interrupted. Tap play below. Check media volume and Bluetooth.",
    );
  }
  function playLocal(value: string, done: () => void) {
    const voice = localVoice(),
      n = run.current;
    if (!voice || document.hidden || !value) {
      playbackIssue();
      return;
    }
    let line: SpeechSynthesisUtterance | undefined;
    const end = (ok: boolean) => {
      if (talk.current !== line || run.current !== n) return;
      clearTimeout(localTimer.current);
      talk.current = undefined;
      speak(false);
      if (ok) done();
      else {
        if (line) window.speechSynthesis?.cancel();
        playbackIssue();
      }
    };
    try {
      line = new SpeechSynthesisUtterance(value);
      line.voice = voice;
      line.lang = voice.lang;
      line.onstart = () => {
        if (talk.current === line && run.current === n) {
          clearTimeout(localTimer.current);
          localTimer.current = setTimeout(
            () => end(false),
            Math.min(300000, 15000 + value.length * 150),
          );
        }
      };
      line.onend = () => end(true);
      line.onerror = () => end(false);
      talk.current = line;
      speak(true);
      localTimer.current = setTimeout(() => end(false), 7000);
      speechSynthesis.speak(line);
    } catch {
      end(false);
    }
  }
  async function replay() {
    const n = run.current;
    warn("");
    speak(true);
    const blocked = () => {
      if (run.current === n) playbackIssue();
    };
    try {
      device.current?.close();
      device.current = player();
      await device.current.play(
        clip,
        () => {
          if (run.current === n) speak(false);
        },
        blocked,
      );
    } catch {
      blocked();
    }
  }
  async function testAudio() {
    if (
      !confirm(
        "Record three seconds and play them back on this device? Nothing is sent or saved.",
      )
    )
      return;
    reset();
    warn("");
    status("Opening microphone");
    const n = run.current;
    const live = () => run.current === n && !document.hidden;
    const stop = (message: string) => {
      if (live()) {
        reset();
        warn(message);
      }
    };
    const blocked = () =>
      stop(
        "Could not play audio. Check microphone permissions, media volume and Bluetooth.",
      );
    try {
      const output = (device.current = player()),
        mic = microphone(output.context);
      let data = "",
        peak = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      cleanup.current = () => {
        clearTimeout(timer);
        mic.stop();
        data = "";
      };
      await mic.prepare();
      if (!live()) return;
      status("Speak for 3 seconds");
      mic.start((chunk) => {
        if (!live()) return;
        const block = atob(chunk);
        if (data.length < 144000) data += block.slice(0, 144000 - data.length);
        for (let i = 1; i < block.length; i += 2)
          peak = Math.max(peak, Math.abs((block.charCodeAt(i) << 24) >> 24));
      }, blocked);
      timer = setTimeout(() => {
        if (!live()) return;
        mic.stop();
        if (!data || peak < 2)
          return stop(
            "No clear microphone signal. Try again closer to the microphone.",
          );
        status("Playing your recording");
        void output
          .play(
            btoa(data),
            () =>
              stop(
                "Test finished. If you heard nothing, check media volume and Bluetooth.",
              ),
            blocked,
          )
          .catch(blocked);
      }, 3000);
    } catch {
      blocked();
    }
  }
  async function start(
    turns = 0,
    binding?: string,
    shared?: ReturnType<typeof player>,
    previous?: { value: string; audio?: string },
  ) {
    if (shared) device.current = undefined;
    reset();
    warn("");
    device.current = shared;
    number(6 - turns);
    callMode(turns > 0);
    status("Connecting");
    const n = run.current;
    const base = { binding, provider, revision: state.revision, model };

    let audio = "";
    function flush() {
      if (!audio) return;
      const data = btoa(audio);
      audio = "";
      tail = tail
        .then(async () => {
          if (!live()) return;
          const r = await call("audio", data);
          queued--;
          if (!ending) write(r.text ?? "");
        })
        .catch(() => fail("Recording stopped. Check the connection."));
    }
    let mic: ReturnType<typeof microphone> | undefined,
      id = "",
      timer: ReturnType<typeof setInterval> | undefined,
      poll: ReturnType<typeof setTimeout> | undefined,
      tail = Promise.resolve(),
      queued = 0,
      ending = false;
    const live = () => run.current === n;
    function fail(message: string) {
      if (live()) {
        reset();
        warn(message);
      }
    }
    const cancel = () => {
      if (id) void send({ ...base, action: "cancel", id }).catch(() => {});
    };
    cleanup.current = () => {
      clearInterval(timer);
      clearTimeout(poll);

      mic?.stop();
      cancel();
    };
    async function call(action: Command["action"], data?: string) {
      const s = await send({ ...base, action, data, id });
      if (!live()) throw Error();
      if (s.message) {
        fail(s.message);
        throw Error();
      }
      return s;
    }
    let lastReply: { value: string; audio?: string } | undefined;
    function next() {
      if (!live()) return;
      talk.current = undefined;
      if (turns > 1 && !document.hidden && binding) {
        poll = setTimeout(() => {
          if (live() && !document.hidden)
            void start(turns - 1, binding, device.current, lastReply);
        }, 500);
      } else {
        callMode(false);
        status("Reply");
      }
    }
    function localReply(value: string) {
      if (!live() || document.hidden) return;
      if (id) {
        cancel();
        id = "";
      }
      if (!localVoice() || !value) {
        callMode(false);
        status("Reply");
        warn("No local PT-BR voice. Read the reply below.");
        return;
      }
      status("Speaking · PT-BR");
      playLocal(value, next);
    }
    async function render(value: string) {
      if (!live() || !id || document.hidden) return;
      allowRender(false);
      status("Checking audio");
      try {
        const output = device.current ?? (device.current = player());
        const s = await send({ ...base, id, action: "render" });
        if (!live() || document.hidden) return;
        if (s.message || s.phase !== "reply") throw Error();
        if (!s.clip) {
          if (turns && available && localVoice() && s.text === value) {
            id = "";
            warn("Live audio not confirmed. Using local PT-BR.");
            localReply(value);
            return;
          }
          throw Error();
        }
        id = "";
        lastReply = { value, audio: s.clip };
        keep(s.clip);
        status("Speaking · Marin");
        const blocked = () => {
          if (live()) playbackIssue();
        };
        try {
          await output.play(s.clip, next, blocked);
        } catch {
          blocked();
        }
      } catch {
        if (!live()) return;

        callMode(false);
        status("Reply");
        warn("Live audio not confirmed. No automatic retry.");
      }
    }
    async function answer() {
      try {
        const s = await call("answer");
        if (s.phase === "waiting") {
          poll = setTimeout(() => void answer(), 1500);
          return;
        }
        if (s.phase !== "reply" || !s.text?.trim()) throw Error();
        const value = s.text;
        lastReply = { value };
        write(value);
        status("Reply");
        const eligible = native && !!id && s.id === id;
        if (!eligible) id = "";
        if (turns) {
          if (useCloud && eligible) await render(value);
          else if (!useCloud || available) localReply(value);
          else {
            callMode(false);
            warn(
              "Reply exceeds the Live limit of 240 characters. Read it below.",
            );
          }
        } else if (eligible) {
          allowRender(true);
          renderRef.current = () => void render(value);
        } else if (native) warn("Live playback is limited to 240 characters.");
      } catch {
        fail("Check the main conversation.");
      }
    }
    async function submit(data: string) {
      status("Waiting");
      try {
        await call("send", data);
        await answer();
      } catch {
        fail("Check the conversation before retrying.");
      }
    }
    async function end() {
      if (!live() || ending) return;
      ending = true;
      clearInterval(timer);
      mic?.stop();
      status("Finishing");
      try {
        flush();
        await tail;
        if (!live()) return;
        const result = await call("finish");
        if (!result.text) throw Error();
        write(result.text);
        if (turns) {
          if (!live() || document.hidden || !binding)
            return fail("Call stopped.");
          await submit(result.text);
          return;
        }
        status("Review");
        submitRef.current = submit;
      } catch {
        fail("No final transcript. Please try again.");
      }
    }
    try {
      if (turns) device.current ??= player();
      mic = microphone(device.current?.context);
      await mic.prepare();
      if (!live()) return;
      const s = await send({ ...base, action: "start" });
      id = s.id ?? "";
      binding = s.binding;
      if (!live()) {
        cancel();
        return;
      }
      if (!id) {
        fail(s.message || "Cannot start.");
        return;
      }
      mic.start(
        (data, signal) => {
          if (!live() || ending) return;
          audio += atob(data);
          if (turns && signal === "idle") {
            if (!previous) return fail("No speech detected. Call ended.");
            reset();
            status("Reply");
            write(previous.value);
            keep(previous.audio ?? "");
            warn("No new speech. Call ended. Last reply shown.");
            return;
          }
          if (turns && signal === "end") {
            void end();
            return;
          }
          if (audio.length < 9600) return;
          if (++queued > 6) {
            fail("Connection too slow. Recording stopped.");
            return;
          }
          flush();
        },
        () => fail("Microphone disconnected."),
      );
      finish.current = () => void end();
      status("Listening");
      let count = 0;
      timer = setInterval(() => {
        time(++count);
        if (count >= 55) {
          if (turns) fail("Time limit reached. Last turn discarded.");
          else void end();
        }
      }, 1000);
    } catch {
      fail("Check HTTPS, microphone permission and provider access.");
    }
  }
  const submitRef = useRef<(text: string) => void>(() => {});
  function play() {
    warn("");
    playLocal(text, () => {});
  }
  function stopPlayback() {
    clearTimeout(localTimer.current);
    const active = talk.current;
    talk.current = undefined;
    if (active) window.speechSynthesis?.cancel();
    device.current?.close();
    device.current = undefined;
    speak(false);
  }
  return (
    <section className={css.panel} aria-label="Voice">
      <header>
        <b>Voice</b>
        <small>Main conversation</small>
      </header>
      {!stage || stage === "Loading" ? (
        <>
          <button disabled={!!stage} onClick={() => void testAudio()}>
            Test mic &amp; speaker · local
          </button>
          <label>
            Provider
            <select
              value={provider}
              disabled={!!stage}
              onChange={(e) => choose(e.target.value as Command["provider"])}
            >
              <option>OpenAI</option>
              <option>Mistral</option>
            </select>
          </label>
          {state.revision ? (
            <>
              <label>
                Voice model
                <select
                  value={model}
                  onChange={(e) => pick(e.target.value)}
                  disabled={!!stage || !model}
                >
                  {state.models.includes("gpt-live-1.2") && (
                    <optgroup label="Realtime Voice">
                      <option value="gpt-live-1.2">gpt-live-1.2</option>
                    </optgroup>
                  )}
                  <optgroup label="Transcription">
                    {state.models
                      .filter((m) => m !== "gpt-live-1.2")
                      .map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                  </optgroup>
                </select>
              </label>
              {native && available && (
                <label>
                  Reply voice
                  <select
                    value={cloud ? "cloud" : "device"}
                    onChange={(e) => chooseCloud(e.target.value === "cloud")}
                  >
                    <option value="device">Device · PT-BR</option>
                    <option value="cloud">GPT-Live · Marin (paid)</option>
                  </select>
                </label>
              )}
              {available || native ? (
                <>
                  <button
                    className={css.primary}
                    disabled={!!stage || !model}
                    onClick={() => {
                      const playback = useCloud
                        ? "Share each short reply (up to 240 characters) with OpenAI in a separate paid GPT-Live voice session. " +
                          (available
                            ? "Long or unconfirmed replies use local PT-BR."
                            : "Long or unconfirmed replies stay as text.")
                        : "Play replies locally in PT-BR.";
                      if (
                        confirm(
                          "Send microphone audio to " +
                            provider +
                            " for paid transcription and automatically send speech after pauses to your main agent? Up to five turns. Background voices can send unintended requests. Use a quiet private room. " +
                            playback,
                        )
                      )
                        void start(5);
                    }}
                  >
                    Start call
                  </button>
                  <small>
                    Speak, then pause to send. Up to five turns.{" "}
                    {useCloud
                      ? "Marin · extra charge for short replies."
                      : "Replies play on this device in PT-BR."}
                  </small>
                </>
              ) : (
                <small>Calls require a local PT-BR voice or GPT-Live.</small>
              )}
              <button disabled={!!stage || !model} onClick={() => void start()}>
                Record &amp; review
              </button>
              <small>
                Manual mode · 55 s max. Edit before sending. Tap to play the
                reply. Both modes send audio to {provider} and may incur
                charges.
              </small>
              <details>
                <summary>Connection</summary>
                <button
                  disabled={!!stage}
                  onClick={() => void settings("refresh")}
                >
                  Refresh models
                </button>
                <button
                  disabled={!!stage}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Remove this provider key for all private sessions?",
                      )
                    )
                      void settings("remove");
                  }}
                >
                  Disconnect
                </button>
              </details>
            </>
          ) : (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void settings("connect");
                }}
              >
                <label>
                  {provider} API key
                  <input
                    ref={key}
                    key={provider}
                    type="password"
                    autoComplete="off"
                    required
                    minLength={12}
                    maxLength={512}
                  />
                </label>
                <button className={css.primary} disabled={!!stage}>
                  Connect & list models
                </button>
              </form>
              <small>
                Stored in Pi Secrets for your private sessions. Only supported
                voice and transcription models are listed. Your main agent
                generates every reply.
              </small>
            </>
          )}
        </>
      ) : (
        <>
          <b role="status">
            {calling && "Turn " + turn + " of 5 · "}
            {stage}
            {stage === "Listening" ? ` · ${seconds}s` : ""}
          </b>
          {stage === "Review" ? (
            <>
              <textarea
                aria-label="Transcript"
                maxLength={4000}
                value={text}
                onChange={(e) => write(e.target.value)}
              />
              <button
                className={css.primary}
                disabled={!text.trim()}
                onClick={() => void submitRef.current(text)}
              >
                Send to main agent
              </button>
            </>
          ) : (
            <p>{text}</p>
          )}
          {calling && stage === "Listening" && (
            <>
              <small>Pause to send automatically.</small>
              <button
                onClick={() => {
                  reset();
                  warn(
                    "Microphone off. Recording discarded. Start a new call to resume.",
                  );
                }}
              >
                Mute &amp; end call
              </button>
            </>
          )}
          {!calling && stage === "Listening" && (
            <button className={css.primary} onClick={() => finish.current()}>
              Finish
            </button>
          )}
          {stage === "Reply" && canRender && !speaking && (
            <button
              onClick={() => {
                if (
                  window.confirm(
                    "Send this reply to OpenAI to generate AI voice? A separate Live session is billed.",
                  )
                )
                  renderRef.current?.();
              }}
            >
              Play with GPT-Live · Marin
            </button>
          )}
          {stage === "Reply" &&
            (speaking ? (
              <button onClick={stopPlayback}>Stop playback</button>
            ) : (
              <>
                {clip && (
                  <button className={css.primary} onClick={() => void replay()}>
                    Replay · no extra charge
                  </button>
                )}
                {available ? (
                  <button onClick={play}>Play reply · PT-BR</button>
                ) : (
                  !clip && (
                    <small>
                      No local Brazilian Portuguese voice available.
                    </small>
                  )
                )}
              </>
            ))}
          {!(calling && stage === "Listening") && (
            <button onClick={reset}>
              {calling
                ? "End call"
                : stage === "Waiting"
                  ? "Stop waiting"
                  : stage === "Reply"
                    ? "Done"
                    : "Cancel"}
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
