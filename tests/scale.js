import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import installer from "@ffmpeg-installer/ffmpeg";
if (!process.env.SCALE_COUNT) {
  for (let n of [1, 2, 4])
    execFileSync(process.execPath, ["tests/scale.js"], {
      env: { ...process.env, SCALE_COUNT: String(n) },
      stdio: "inherit",
    });
} else {
  process.env.WORKERS = process.env.SCALE_COUNT;
  process.env.DATA_DIR = fs.mkdtempSync("test-vault-workers-");
  const { root, run, all } = await import("../db.js");
  execFileSync(process.env.FFMPEG || installer.path, [
    "-loglevel",
    "error",
    "-i",
    "example/Inside TCP.mp4",
    "-t",
    "4",
    "-c",
    "copy",
    root + "/clip.mp4",
  ]);
  let start = performance.now(),
    ids = [];
  for (let i = 0; i < 4; i++) {
    let id = randomUUID();
    fs.mkdirSync(root + "/" + id);
    fs.copyFileSync(root + "/clip.mp4", root + "/" + id + "/source");
    run(
      "insert into videos(id,owner,title,status,created) values(?,?,?,'Queued',?)",
      id,
      "scale",
      "Clip " + i,
      i,
    );
    ids.push(id);
  }
  await import("../worker.js");
  let peak = 0;
  while (performance.now() - start < 240000) {
    let jobs = all("select status,levels from videos");
    peak = Math.max(peak, jobs.filter((j) => j.status === "Encoding").length);
    if (
      jobs.every(
        (j) => j.status === "Ready" && JSON.parse(j.levels).length === 4,
      )
    ) {
      console.log({
        workers: process.env.WORKERS,
        peak,
        seconds: (performance.now() - start) / 1000,
      });
      for (let id of ids)
        fs.rmSync(root + "/" + id, { recursive: true, force: true });
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  process.exit(1);
}
