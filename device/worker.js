import { Input, BlobSource, ALL_FORMATS, AudioSampleSink } from "mediabunny";
import { env, pipeline } from "@huggingface/transformers";
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = self.location.origin + "/engine/";
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = self.location.origin + "/engine/";
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;
const status = (text) => postMessage({ type: "status", text });
const rate = 16000;
const windowSeconds = 24;

// Decode only the current window. Use packet timestamps to preserve gaps and
// average channels and adjacent PCM samples before speech recognition.
async function audio(sink, start, end) {
  const pcm = new Float32Array(Math.ceil((end - start) * rate));
  const weights = new Uint16Array(pcm.length);
  let samples = 0;
  for await (const sample of sink.samples(start, end)) {
    try {
      const {
        numberOfFrames: n,
        numberOfChannels: channels,
        sampleRate: sr,
        timestamp,
      } = sample;
      const mono = new Float32Array(n),
        plane = new Float32Array(n);
      for (let c = 0; c < channels; c++) {
        sample.copyTo(plane, { planeIndex: c, format: "f32-planar" });
        for (let i = 0; i < n; i++) mono[i] += plane[i] / channels;
      }
      for (let i = 0; i < n; i++) {
        const from = Math.floor((timestamp - start + i / sr) * rate);
        const to =
          sr < rate
            ? Math.floor((timestamp - start + (i + 1) / sr) * rate)
            : from + 1;
        for (let k = Math.max(0, from); k < Math.min(to, pcm.length); k++) {
          pcm[k] += mono[i];
          weights[k]++;
          samples++;
        }
      }
    } finally {
      sample.close();
    }
  }
  let peak = 0;
  for (let k = 0; k < pcm.length; k++)
    if (weights[k]) {
      pcm[k] /= weights[k];
      peak = Math.max(peak, Math.abs(pcm[k]));
    }
  if (!samples)
    throw Error(
      "No decodable audio in this section. Try an MP4 with AAC audio, WebM or WAV.",
    );
  if (peak < 0.0005) return null;
  // Avoid long silent tails and give speech at the first frame a short lead-in.
  let last = pcm.length - 1;
  while (last > 0 && Math.abs(pcm[last]) < 0.0005) last--;
  const speech = pcm.subarray(0, last + rate / 2);
  const padded = new Float32Array(speech.length + rate / 2);
  padded.set(speech, rate / 2);
  return padded;
}
let ack;
onmessage = async ({ data }) => {
  if (data.type === "saved") {
    ack?.();
    return;
  }
  let input;
  try {
    const { file, language, offset } = data;
    input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw Error("This file has no audio track.");
    if (!(await track.canDecode()))
      throw Error(
        "Audio codec unavailable. Try desktop Chrome or Edge with AAC, Opus or WAV audio.",
      );
    const total = await track.computeDuration();
    if (!(total > 0 && Number.isFinite(total)))
      throw Error("Could not read audio duration.");
    postMessage({ type: "duration", total });
    const sink = new AudioSampleSink(track);
    let model;
    for (let start = offset; start < total - 0.001; start += windowSeconds) {
      const end = Math.min(start + windowSeconds, total);
      const a = Math.max(0, start - 2),
        b = Math.min(end + 2, total);
      status("Decoding audio");
      const pcm = await audio(sink, a, b);
      const rows = [];
      if (pcm) {
        if (!model) {
          status("Loading Whisper on this device");
          model = await pipeline(
            "automatic-speech-recognition",
            "whisper-tiny",
            {
              device: "wasm",
              dtype: "q8",
              local_files_only: true,
              progress_callback: (e) => {
                if (e.status === "progress" && Number.isFinite(e.progress))
                  status(
                    "Loading " +
                      e.file.split("/").pop() +
                      " · " +
                      Math.floor(e.progress) +
                      "%",
                  );
              },
            },
          );
        }
        status("Transcribing on this device");
        const result = await model(pcm, {
          return_timestamps: true,
          task: "transcribe",
          ...(language === "auto" ? {} : { language }),
        });
        const parts = result.chunks?.length
          ? result.chunks
          : [{ timestamp: [0, b - a], text: result.text }];
        for (const part of parts) {
          const text = part.text.trim(),
            s = Math.max(a, a + (part.timestamp[0] ?? 0) - 0.5),
            e = Math.min(b, a + (part.timestamp[1] ?? pcm.length / rate) - 0.5);
          if (!text || e <= s || /^\[.*\]$/.test(text)) continue;
          if ((s + e) / 2 >= start && (s + e) / 2 < end)
            rows.push({
              start: Math.max(start, s),
              end: Math.min(end, e),
              text,
            });
        }
      }
      await new Promise((resolve) => {
        ack = resolve;
        postMessage({ type: "chunk", rows, end, total });
      });
    }
    postMessage({ type: "done" });
  } catch (e) {
    postMessage({ type: "error", text: String(e.message || e).slice(0, 350) });
  } finally {
    input?.dispose();
  }
};
