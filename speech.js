import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import installer from "@ffmpeg-installer/ffmpeg";
import { one, run, root, setCues } from "./db.js";

const exec = promisify(execFile);
export const speechEnabled = Boolean(
  process.env.SPEECH_CLI &&
    process.env.SPEECH_MODEL &&
    !process.env.WHISPER_MODEL,
);
export const languages = [
  "auto",
  "en",
  "hi",
  "ta",
  "te",
  "bn",
  "mr",
  "gu",
  "ur",
  "es",
  "fr",
  "de",
  "ja",
  "zh",
  "ko",
  "pt",
  "ar",
];
export function normalize(result, duration) {
  return result.transcription.flatMap((row) => {
    const start = Math.max(0, Number(row.offsets.from) / 1000);
    const end = Math.min(duration, Number(row.offsets.to) / 1000);
    const text = String(row.text || "").trim();
    return text && end > start && !/^\s*(\[.*\]|\(.*\)|[♪♫\s]+)\s*$/u.test(text)
      ? [{ start, end, text }]
      : [];
  });
}
// One CLI at a time so two completed encodes cannot load two models.
async function recognize(v) {
  const dir = path.join(root, v.id);
  const tmp = await fs.mkdtemp(path.join(dir, "asr-"));
  const lang = v.ai.split(":")[1] || "auto";
  const options = {
    cwd: tmp,
    windowsHide: true,
    timeout: 900000,
    maxBuffer: 4 * 1024 * 1024,
  };
  const pending = () =>
    one("select 1 from videos where id=? and ai='Transcribing'", v.id);
  const finish = (state) =>
    run("update videos set ai=? where id=? and ai='Transcribing'", state, v.id);
  try {
    const { stderr } = await exec(
      process.env.FFMPEG || installer.path,
      [
        "-hide_banner",
        "-nostdin",
        "-threads",
        "1",
        "-protocol_whitelist",
        "file,pipe",
        "-format_whitelist",
        "mov,matroska,webm,avi,mpeg,mpegts,flv,asf,ogg",
        "-i",
        path.join(dir, "source"),
        "-map",
        "0:a:0",
        "-vn",
        "-t",
        String(v.duration),
        "-af",
        "volumedetect",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        "audio.wav",
      ],
      options,
    );
    if (!pending()) return;
    if (Number(stderr.match(/max_volume: ([-.\d]+)/)?.[1]) < -65) {
      finish("No speech detected");
      return;
    }
    await exec(
      process.env.SPEECH_CLI,
      [
        "-m",
        path.resolve(process.env.SPEECH_MODEL),
        "-t",
        "1",
        "-bs",
        "1",
        "-bo",
        "1",
        "-l",
        lang,
        "-ml",
        "86",
        "-sow",
        "-oj",
        "-of",
        "result",
        "-f",
        "audio.wav",
      ],
      options,
    );
    const raw = JSON.parse(
      await fs.readFile(path.join(tmp, "result.json"), "utf8"),
    );
    const rows = normalize(raw, v.duration);
    if (!pending()) return;
    if (!rows.length) {
      finish("No speech detected");
      return;
    }
    setCues(v.id, rows, "Whisper · " + (raw.result?.language || lang));
  } catch (e) {
    finish(
      /matches no streams|does not contain any stream/.test(e.stderr || "")
        ? "No audio track"
        : "Transcription failed",
    );
    console.warn("Speech job failed", e.code || e.name);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}
async function drain() {
  let job;
  try {
    job = one(
      "select id,ai,duration from videos where ai like 'Queued:%' and status='Ready' order by created limit 1",
    );
    if (
      job &&
      run(
        "update videos set ai='Transcribing' where id=? and ai=?",
        job.id,
        job.ai,
      ).changes
    )
      await recognize(job);
  } catch (e) {
    if (job)
      run(
        "update videos set ai='Transcription failed' where id=? and ai='Transcribing'",
        job.id,
      );
    console.error("Speech queue", e.code || e.name);
  } finally {
    setTimeout(drain, 1000).unref();
  }
}
if (speechEnabled) {
  run(
    "update videos set ai='Queued:auto' where status='Ready' and fingerprint is not null and ai in ('No captions','Transcribing') and not exists(select 1 from cues where video=videos.id)",
  );
  drain();
}
