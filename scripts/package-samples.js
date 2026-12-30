// Build once in the image. A guest gets a private copy of the packaged streams.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
process.env.DATA_DIR = "build-queue";
process.env.WORKERS = "1";
const { run, all, root } = await import("../db.js");
for (const f of fs.readdirSync("example").filter((x) => x.endsWith(".mp4"))) {
  const id = randomUUID();
  fs.mkdirSync(path.join(root, id));
  fs.copyFileSync("example/" + f, path.join(root, id, "source"));
  run(
    "insert into videos(id,title,created,status) values(?,?,?,'Queued')",
    id,
    f.slice(0, -4),
    Date.now(),
  );
}
await import("../worker.js");
for (let i = 0; i < 900; i++) {
  const jobs = all("select * from videos");
  if (jobs.some((v) => v.status === "Failed"))
    throw Error("Sample encoding failed");
  if (jobs.length === 3 && jobs.every((v) => v.status === "Ready")) {
    for (let v of jobs) {
      const dest = path.join("example", v.title);
      fs.cpSync(path.join(root, v.id, v.worker), dest, { recursive: true });
      fs.writeFileSync(
        path.join(dest, "info.json"),
        JSON.stringify({ duration: v.duration, levels: v.levels }),
      );
    }
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 1000));
}
throw Error("Samples timed out");
