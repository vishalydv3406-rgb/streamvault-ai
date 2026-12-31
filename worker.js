import { remote, endpoint } from "./remote.js";
import { all, one, run, root, setCues } from "./db.js";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import installer from "@ffmpeg-installer/ffmpeg";
import { pipeline } from "node:stream/promises";
import { randomUUID } from "node:crypto";
const hosted = Boolean(process.env.RENDER || process.env.DEMO_MODE);
const ff = process.env.FFMPEG || installer.path;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function processVideo(v, offload) {
  const cancellation = new AbortController();
  let dir = path.join(root, v.id),
    out = path.join(dir, v.worker);
  fs.mkdirSync(out, { recursive: true });
  let active,
    alive = true;
  function update(sql, ...args) {
    return run(
      "update videos set " + sql + " where id=? and worker=?",
      ...args,
      v.id,
      v.worker,
    ).changes;
  }
  let timer = setInterval(() => {
    if (!update("heartbeat=?", Date.now())) {
      alive = false;
      active?.kill();
      cancellation.abort();
    }
  }, 3000);
  function exec(bin, args, progress) {
    return new Promise((resolve, reject) => {
      let log = "";
      active = spawn(bin, args, {
        cwd: out,
        windowsHide: true,
        timeout: hosted ? 600000 : 12 * 3600000,
        stdio: ["ignore", "pipe", "pipe"],
      });
      active.stderr.on("data", (d) => (log = (log + d).slice(-16000)));
      active.stdout.on("data", (d) => {
        let m = String(d).match(/out_time_ms=(\d+)/);
        if (m && progress) progress(+m[1] / 1e6);
      });
      active.on("error", reject);
      active.on("close", (code) =>
        code !== 0
          ? reject(Error(log.slice(-1800) || "Process stopped"))
          : resolve(log),
      );
    });
  }
  try {
    const source = path.join(dir, "source");
    if (!fs.existsSync(source)) {
      const parts = all("select n from parts where video=? order by n", v.id);
      for (const { n } of parts) {
        if (!alive) throw Error("Cancelled");
        await pipeline(
          fs.createReadStream(path.join(dir, String(n))),
          fs.createWriteStream(path.join(out, "assembling"), {
            flags: n ? "a" : "w",
          }),
        );
      }
      if (fs.statSync(path.join(out, "assembling")).size !== v.size)
        throw Error("Size mismatch");
      fs.renameSync(path.join(out, "assembling"), source);
      for (const { n } of parts) fs.unlinkSync(path.join(dir, String(n)));
    }
    const input = [
      "-hide_banner",
      "-nostdin",
      "-y",
      "-threads",
      hosted ? "1" : "2",
      "-filter_threads",
      "1",
      "-protocol_whitelist",
      "file,pipe",
      "-format_whitelist",
      "mov,matroska,webm,avi,mpeg,mpegts,flv,asf,ogg",
      "-i",
      source,
    ];
    let info = await exec(ff, [
      ...input,
      "-map",
      "0:v:0",
      "-frames:v",
      "1",
      "-vf",
      "scale=720:-2",
      "poster.jpg",
    ]);
    let dims = info.match(/Video:.*?\b(\d{2,5})x(\d{2,5})\b/),
      time = info.match(/Duration: (\d+):(\d+):([\d.]+)/);
    if (!dims || !time) throw Error("Cannot read video dimensions or duration");
    let duration = +time[1] * 3600 + +time[2] * 60 + +time[3],
      audio = info.includes("Audio:"),
      short = Math.min(+dims[1], +dims[2]);
    if (hosted && (duration > 300 || +dims[1] * +dims[2] > 2073600))
      throw Error("Demo limit is 5 minutes and 1080p");
    let levels = [360, 480, 720, 1080, 1440, 2160].filter(
      (h) => h <= short && (!hosted || h <= 720),
    );
    if (!levels.length) levels = [short - (short % 2)];
    let args = [
      ...input,
      "-progress",
      "pipe:1",
      "-c:v",
      "libx264",
      "-preset",
      hosted ? "ultrafast" : "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-force_key_frames",
      "expr:gte(t,n_forced*4)",
      "-sc_threshold",
      "0",
    ];
    for (let [i, h] of levels.entries()) {
      let rate = [800, 1400, 2800, 5000, 9000, 16000][i];
      args.push(
        "-map",
        "0:v:0",
        "-filter:v:" + i,
        "scale='if(gt(iw,ih),-2," + h + ")':'if(gt(iw,ih)," + h + ",-2)'",
        "-b:v:" + i,
        rate + "k",
        "-threads:v:" + i,
        hosted ? "1" : "2",
      );
    }
    if (audio)
      args.push(
        "-map",
        "0:a:0",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-ac",
        "2",
        "-ar",
        "48000",
      );
    args.push(
      ...(hosted ? ["-t", "300"] : []),
      "-f",
      "dash",
      "-init_seg_name",
      "init-stream$RepresentationID$.mp4",
      "-media_seg_name",
      "chunk-stream$RepresentationID$-$Number%05d$.mp4",
      "-seg_duration",
      "4",
      "-use_timeline",
      "1",
      "-adaptation_sets",
      // FFmpeg 5 rejects a shared DASH set if even-pixel scaling rounds
      // the display ratio (e.g. 854x480 vs 1280x720). Isolate video
      // representations while retaining one adaptive HLS master playlist.
      levels.map((_, index) => "id=" + index + ",streams=" + index).join(" ") +
        (audio ? " id=" + levels.length + ",streams=a" : ""),
      "-hls_playlist",
      "1",
      "manifest.mpd",
    );
    update("duration=?,levels=?", duration, JSON.stringify(levels));
    if (offload) {
      update("progress=5");
      await remote(source, out, levels, audio, cancellation.signal);
    } else
      await exec(ff, args, (t) =>
        update("progress=?", Math.min(99, Math.round((t / duration) * 100))),
      );
    for (let name of [
      "manifest.mpd",
      "master.m3u8",
      ...levels.map((_, i) => "media_" + i + ".m3u8"),
    ])
      if (!fs.statSync(path.join(out, name)).size)
        throw Error("Missing " + name);
    // Validate every referenced media resource before publication.
    for (const playlist of fs
      .readdirSync(out)
      .filter((f) => f.endsWith(".m3u8"))) {
      const text = fs.readFileSync(path.join(out, playlist), "utf8");
      const resources = [
        ...text.split(/\r?\n/).filter((x) => x && !x.startsWith("#")),
        ...Array.from(text.matchAll(/URI="([^"]+)"/g), (m) => m[1]),
      ];
      for (const f of resources)
        if (
          !/^[\w-]+\.(mp4|m4s|m3u8)$/.test(f) ||
          !fs.statSync(path.join(out, f)).size
        )
          throw Error("Invalid HLS reference " + f);
    }
    const autoSpeech =
      process.env.SPEECH_CLI &&
      process.env.SPEECH_MODEL &&
      !process.env.WHISPER_MODEL &&
      v.fingerprint;
    update(
      "status='Ready',progress=100,error=NULL,ai=case when ai='No captions' then ? else ai end",
      !audio ? "No audio track" : autoSpeech ? "Queued:auto" : "No captions",
    );
    if (process.env.OCR === "1") {
      try {
        await exec(ff, [
          ...input,
          "-vf",
          "fps=1/8:start_time=0,scale=1280:-2",
          "slide-%06d.jpg",
        ]);
        let previous = "";
        for (let file of fs
          .readdirSync(out)
          .filter((x) => x.startsWith("slide-") && x.endsWith(".jpg"))
          .sort()) {
          if (!alive) break;
          await exec("tesseract", [
            file,
            "recognized",
            "-l",
            process.env.OCR_LANGUAGE || "eng",
          ]);
          let text = fs
            .readFileSync(path.join(out, "recognized.txt"), "utf8")
            .trim();
          let start = (Number(file.slice(6, 12)) - 1) * 8;
          if (text && text !== previous && start < duration)
            run(
              "insert into slides values(?,?,?,?)",
              v.id,
              start,
              Math.min(duration, start + 8),
              text,
            );
          previous = text;
          fs.unlinkSync(path.join(out, file));
        }
      } catch (e) {
        console.error("OCR", e.message);
      }
    }
    if (
      audio &&
      process.env.WHISPER_MODEL &&
      !one("select 1 from cues where video=?", v.id)
    ) {
      update("ai='Transcribing'");
      try {
        await exec(ff, [
          ...input,
          "-vn",
          "-ar",
          "16000",
          "-ac",
          "1",
          "speech.wav",
        ]);
        await exec(process.env.PYTHON || "python", [
          path.resolve("scripts/transcribe.py"),
          process.env.WHISPER_MODEL,
        ]);
        if (alive && !one("select 1 from cues where video=?", v.id))
          setCues(
            v.id,
            JSON.parse(fs.readFileSync(path.join(out, "speech.json"))),
            "Whisper",
          );
      } catch (e) {
        console.error(e.message);
        update("ai='Transcription failed'");
      } finally {
        fs.rmSync(path.join(out, "speech.wav"), { force: true });
      }
    }
  } catch (e) {
    console.error(e.message);
    update(
      "status=?,error=?",
      v.attempts < 2 ? "Queued" : "Failed",
      "Video processing failed. Check the input format and worker log.",
    );
  } finally {
    clearInterval(timer);
  }
}
async function loop(offload = false) {
  while (true) {
    let now = Date.now();
    const eligible = offload
      ? " and fingerprint is not null and size<=67108864 and attempts=0"
      : "";
    let job = one(
      "update videos set status='Encoding',worker=?,heartbeat=?,attempts=attempts+1,progress=0 where id=(select id from videos where (status='Queued' or (status='Encoding' and heartbeat<?))" +
        eligible +
        " order by created limit 1) returning *",
      (offload ? "edge-" : "local-") + randomUUID(),
      now,
      now - 60000,
    );
    if (job) await processVideo(job, offload);
    else await sleep(offload ? 350 : 650);
  }
}
if (endpoint) loop(true);
for (let i = 0; i < Number(process.env.WORKERS || 1); i++) loop();
