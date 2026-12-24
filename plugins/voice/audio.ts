// PCM16 mono, 24 kHz. Preserve fractional phase between browser blocks.
export function encoder(rate: number) {
  let phase = 0,
    sum = 0,
    count = 0;
  return (samples: Float32Array) => {
    let binary = "";
    for (const value of samples) {
      sum += value;
      count++;
      phase += 24000;
      while (phase >= rate) {
        phase -= rate;
        const n = Math.round(
          Math.max(-1, Math.min(1, count ? sum / count : value)) * 32767,
        );
        binary += String.fromCharCode(n & 255, (n >> 8) & 255);
        sum = count = 0;
      }
    }
    return btoa(binary);
  };
}
export function microphone(shared?: AudioContext) {
  const context = shared ?? new AudioContext();
  let media: MediaStream | undefined,
    node: ScriptProcessorNode | undefined,
    source: MediaStreamAudioSourceNode | undefined,
    closed = false;
  function stop() {
    closed = true;
    if (node) {
      node.onaudioprocess = null;
      node.disconnect();
    }
    source?.disconnect();
    media?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    if (!shared) void context.close().catch(() => {});
  }
  return {
    stop,
    async prepare() {
      const resume = context.resume();
      resume.catch(() => {});
      media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, channelCount: 1 },
      });
      if (closed) {
        stop();
        throw Error();
      }
      await deadline(resume);
    },
    start(onChunk: (data: string, signal: string) => void, onEnd: () => void) {
      if (closed || !media || context.state !== "running") throw Error();
      source = context.createMediaStreamSource(media);
      const encode = encoder(context.sampleRate),
        detect = detector(context.sampleRate);
      node = context.createScriptProcessor(2048, 1, 1);
      node.onaudioprocess = (e) => {
        if (!closed) {
          const samples = e.inputBuffer.getChannelData(0);
          onChunk(encode(samples), detect(samples));
        }
      };
      for (const t of media.getTracks()) t.onended = onEnd;
      source.connect(node);
      node.connect(context.destination);
    },
  };
}
// End only after sustained speech and a pause. Silence/noise timeouts never submit.
export function detector(rate: number) {
  let speech = 0,
    pause = 0,
    elapsed = 0;
  return (frame: Float32Array) => {
    const seconds = frame.length / rate;
    elapsed += seconds;
    let energy = 0;
    for (const x of frame) energy += x * x;
    if (energy / frame.length > 0.00032) {
      speech += seconds;
      pause = 0;
    } else {
      pause += seconds;
      if (pause > 0.4 && speech < 0.28) speech = 0;
    }
    if (speech >= 0.28 && pause >= 1.45) return "end";
    if (speech < 0.28 && elapsed >= 12) return "idle";
    return "listen";
  };
}
// Safari may keep resume() pending until a new foreground gesture.
async function deadline(promise: Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("Audio blocked")), 2500);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
// Keep one gesture-opened context for the call. Capture tracks still stop before playback.
export function player() {
  const context = new AudioContext();
  const ready = context.resume();
  ready.catch(() => {});
  let closed = false,
    src: AudioBufferSourceNode | undefined,
    timer: ReturnType<typeof setTimeout> | undefined;
  function stop() {
    clearTimeout(timer);
    if (src) {
      src.onended = null;
      try {
        src.stop();
      } catch {}
      src.disconnect();
      src = undefined;
    }
  }
  return {
    context,
    close() {
      if (closed) return;
      closed = true;
      stop();
      void context.close().catch(() => {});
    },
    async play(clip: string, done: () => void, blocked: () => void) {
      if (closed) throw Error("Closed");
      if (context.state !== "running") await deadline(ready);
      if (context.state !== "running") await deadline(context.resume());
      if (closed || context.state !== "running") throw Error("Audio blocked");
      stop();
      const bytes = atob(clip);
      if (!bytes.length || bytes.length % 2 || bytes.length > 720000)
        throw Error();
      const buffer = context.createBuffer(1, bytes.length / 2, 24000);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] =
          (((bytes.charCodeAt(i * 2) | (bytes.charCodeAt(i * 2 + 1) << 8)) <<
            16) >>
            16) /
          32768;
      src = context.createBufferSource();
      src.buffer = buffer;
      src.connect(context.destination);
      src.onended = () => {
        stop();
        if (!closed) done();
      };
      timer = setTimeout(
        () => {
          stop();
          if (!closed) blocked();
        },
        3000 + bytes.length / 48,
      );
      try {
        src.start();
      } catch (error) {
        stop();
        throw error;
      }
    },
  };
}
