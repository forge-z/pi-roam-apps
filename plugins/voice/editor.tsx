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
  const native = model === "gpt-live-1.2",
    renderRef = useRef<(() => void) | undefined>(undefined),
    [canRender, allowRender] = useState(false);
  const key = useRef<HTMLInputElement>(null),
    run = useRef(0),
    cleanup = useRef<() => void>(() => {}),
    finish = useRef<() => void>(() => {}),
    talk = useRef(false);
  function reset() {
    run.current++;
    allowRender(false);
    renderRef.current = undefined;
    callMode(false);
    cleanup.current();
    cleanup.current = () => {};
    if (talk.current) window.speechSynthesis?.cancel();
    talk.current = false;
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
  async function start(turns = 0, binding?: string) {
    reset();
    warn("");
    callMode(turns > 0);
    status("Connecting");
    const n = run.current;
    const base = { binding, provider, revision: state.revision, model };
    let output: ReturnType<typeof player> | undefined;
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
      output?.close();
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
    function next() {
      if (!live()) return;
      talk.current = false;
      if (turns > 1 && !document.hidden && binding) {
        poll = setTimeout(() => {
          if (live() && !document.hidden) void start(turns - 1, binding);
        }, 500);
      } else {
        callMode(false);
        status("Reply");
      }
    }
    async function render() {
      if (!live() || !id || document.hidden) return;
      allowRender(false);
      status("Checking audio");
      try {
        output ??= player();
        const s = await send({ ...base, id, action: "render" });
        if (!live() || document.hidden) return;
        if (!s.clip) throw Error();
        id = "";
        status("Speaking");
        await output.play(s.clip, next);
      } catch {
        if (live()) {
          warn(
            "Live playback unavailable or transcript mismatch. Read the reply below.",
          );
          status("Reply");
          callMode(false);
        }
      }
    }
    async function answer() {
      try {
        const s = await call("answer");
        if (s.phase === "waiting") poll = setTimeout(() => void answer(), 1500);
        else if (s.phase === "reply") {
          write(s.text ?? "");
          status("Reply");
          if (native) {
            if (s.id && s.id === id) {
              if (turns) await render();
              else {
                allowRender(true);
                renderRef.current = () => void render();
              }
            } else {
              id = "";
              callMode(false);
              warn("Live playback is limited to short replies.");
            }
            return;
          }
          id = "";
          if (turns && s.text) {
            const voice = localVoice();
            if (!voice || document.hidden) {
              callMode(false);
              return;
            }
            status("Speaking");
            const line = new SpeechSynthesisUtterance(s.text);
            line.voice = voice;
            line.lang = voice.lang;
            line.onerror = () => {
              if (live()) {
                talk.current = false;
                callMode(false);
                status("Reply");
                warn("Playback unavailable. Call ended.");
              }
            };
            line.onend = next;
            talk.current = true;
            speechSynthesis.speak(line);
          }
        } else throw Error();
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
      if (native && turns) output = player();
      mic = microphone();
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
          if (turns && signal === "idle")
            return fail("No speech detected. Call ended.");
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
    const voice = localVoice();
    if (!voice) return;
    if (talk.current) {
      speechSynthesis.cancel();
      speak(false);
      talk.current = false;
      return;
    }
    const line = new SpeechSynthesisUtterance(text);
    line.voice = voice;
    line.lang = voice.lang;
    line.onend = line.onerror = () => {
      talk.current = false;
      speak(false);
    };
    talk.current = true;
    speak(true);
    speechSynthesis.speak(line);
  }
  return (
    <section className={css.panel} aria-label="Voice">
      <header>
        <b>Voice</b>
        <small>Main conversation</small>
      </header>
      {!stage || stage === "Loading" ? (
        <>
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
              <button
                className={css.primary}
                disabled={!!stage || !model}
                onClick={() => void start()}
              >
                Start talking
              </button>
              <small>
                Up to 55 s. Audio goes to {provider} for live transcription.
                Charges may apply. Review before sending to your main agent.
              </small>
              {native && (
                <small>
                  GPT-Live · Beta. The main agent answers. Spontaneous model
                  audio is muted. Live playback sends short replies (up to 240
                  characters) to OpenAI for a separate, billable AI voice
                  session. Playback waits for a transcript match.
                </small>
              )}
              {available || native ? (
                <details>
                  <summary>Hands-free call · Beta</summary>
                  <p>
                    Up to five turns. Pauses send speech automatically to your
                    main agent. Background voices can be mistaken for
                    instructions. Use a quiet, private room. Replies play aloud
                    on this device.
                  </p>
                  <button
                    disabled={!!stage || !model}
                    onClick={() => {
                      if (
                        window.confirm(
                          native
                            ? "Send transcribed speech automatically, share each short main-agent reply with OpenAI for paid voice playback, and play it aloud? Up to five turns. Avoid private information."
                            : "Send transcribed speech automatically for up to five turns and play replies aloud?",
                        )
                      )
                        void start(5);
                    }}
                  >
                    Start call
                  </button>
                </details>
              ) : (
                <small>
                  Hands-free calls require a local PT-BR voice on this device.
                </small>
              )}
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
            (available ? (
              <button onClick={play}>
                {speaking ? "Stop playback" : "Play reply · PT-BR"}
              </button>
            ) : (
              <small>No local Brazilian Portuguese voice available.</small>
            ))}
          <button onClick={reset}>
            {calling
              ? "End call"
              : stage === "Waiting"
                ? "Stop waiting"
                : stage === "Reply"
                  ? "Done"
                  : "Cancel"}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
