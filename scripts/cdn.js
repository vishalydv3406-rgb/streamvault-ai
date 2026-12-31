import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
const target = "dist/lessons-v1";
fs.mkdirSync(target, { recursive: true });
const url = "https://streamvault-ai.onrender.com/public-lessons.tar";
let r;
for (let i = 0; i < 4; i++) {
  try {
    r = await fetch(url, { signal: AbortSignal.timeout(90000) });
    if (r.ok && r.headers.get("content-type") === "application/x-tar") break;
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 7000));
}
if (!r?.ok || r.headers.get("content-type") !== "application/x-tar")
  throw Error("Lesson source is unavailable");
const archive = Buffer.from(await r.arrayBuffer());
const list = execFileSync("tar", ["-tf", "-"], {
  input: archive,
  encoding: "utf8",
})
  .trim()
  .split("\n");
if (!list.every((x) => /^[0-2]\/([\w-]+\.(mp4|m4s|mpd|m3u8|jpg))?$/.test(x)))
  throw Error("Unexpected archive entries");
execFileSync("tar", ["--no-same-owner", "-xf", "-", "-C", target], {
  input: archive,
});
for (let n = 0; n < 3; n++) {
  const dir = path.join(target, String(n));
  for (let file of [
    "master.m3u8",
    "media_0.m3u8",
    "poster.jpg",
    "manifest.mpd",
  ])
    if (!fs.statSync(path.join(dir, file)).size) throw Error(file);
}
fs.writeFileSync(
  "dist/index.html",
  '<!doctype html><title>StreamVault lessons</title><a href="https://streamvault-ai.onrender.com">Open StreamVault</a>',
);
console.log("Published", list.length, "generated lesson assets");
