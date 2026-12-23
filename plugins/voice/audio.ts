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
export function microphone() {
  const context = new AudioContext();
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
    media?.getTracks().forEach((t) => t.stop());
    void context.close().catch(() => {});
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
      await resume;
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
