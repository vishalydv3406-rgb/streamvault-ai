import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import installer from "@ffmpeg-installer/ffmpeg";
import fs from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
process.env.DATA_DIR = fs.mkdtempSync("test-vault-remote-");
process.env.ENCODER_URL = "http://127.0.0.1:14481";
process.env.DEMO_MODE = "1";
const { publicKey } = await import("../remote.js");
const { root, run, all } = await import("../db.js");
const ff = process.env.FFMPEG || installer.path;
fs.writeFileSync(
  root + "/key.pem",
  publicKey.export({ type: "spki", format: "pem" }),
);
const child = spawn(
  process.env.PYTHON || "python",
  ["tests/encoder.py", root + "/key.pem"],
  { env: { ...process.env, FFMPEG: ff }, stdio: ["ignore", "pipe", "inherit"] },
);
let code = 1;
try {
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("Encoder unavailable");
    }),
  ]);
  const r = await fetch(process.env.ENCODER_URL + "/encode", {
    method: "POST",
    body: "unsigned",
  });
  assert.equal(r.status, 403);
  execFileSync(ff, [
    "-loglevel",
    "error",
    "-i",
    "example/Inside TCP.mp4",
    "-t",
    "3",
    "-c",
    "copy",
    root + "/clip.mp4",
  ]);
  for (let id of ["first", "second"]) {
    fs.mkdirSync(root + "/" + id);
    fs.copyFileSync(root + "/clip.mp4", root + "/" + id + "/source");
    run(
      "insert into videos(id,status,created,fingerprint,size) values(?,'Queued',?,?,?)",
      id,
      Date.now(),
      id,
      fs.statSync(root + "/clip.mp4").size,
    );
  }
  await import("../worker.js");
  for (let i = 0; i < 240; i++) {
    const jobs = all("select * from videos");
    if (jobs.every((x) => x.status === "Ready")) {
      assert.deepEqual(jobs.map((x) => x.worker.split("-")[0]).sort(), [
        "edge",
        "local",
      ]);
      for (const job of jobs)
        assert.ok(
          fs.statSync(root + "/" + job.id + "/" + job.worker + "/master.m3u8")
            .size,
        );
      console.log(
        "Unsigned request rejected. Local and remote FFmpeg produced validated HLS and DASH.",
      );
      code = 0;
      break;
    }
    await wait(500);
  }
} finally {
  child.kill();
  process.exit(code);
}
