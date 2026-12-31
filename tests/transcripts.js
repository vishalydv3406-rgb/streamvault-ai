// Run in the app image: docker run --rm <image> node tests/transcripts.js
// This supplies only MP4 bytes through the normal API. No captions are inserted.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "speech-test-"));
process.env.PORT = "14483";
process.env.HOST = "127.0.0.1";
delete process.env.RENDER;
delete process.env.ENCODER_URL;
const url = "http://127.0.0.1:14483/";
let cookie = "";
async function api(path, body) {
  const raw = Buffer.isBuffer(body);
  const response = await fetch(url + path, {
    method: raw ? "PUT" : body ? "POST" : "GET",
    headers: {
      cookie,
      "x-vault": "1",
      ...(raw ? { "x-hash": digest(body) } : {}),
    },
    body: raw ? body : JSON.stringify(body),
  });
  assert.equal(response.status, 200, path);
  if (response.headers.has("set-cookie"))
    cookie = response.headers.get("set-cookie").split(";")[0];
  return response.headers.get("content-type").includes("application/json")
    ? response.json()
    : response.text();
}
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
try {
  await import("../server.js");
  await wait(300);
  assert.ok((await api("healthz")).speechEnabled);
  await api("register", {
    email: "speech@example.com",
    password: "transcript-check",
  });
  const bytes = readFileSync("voice-check.mp4");
  const { id } = await api("upload", {
    title: "Uncaptioned clip",
    fingerprint: digest(bytes),
    size: bytes.length,
  });
  await api("part/" + id + "/0", bytes);
  await api("finish/" + id, {});
  for (let i = 0; i < 240; i++) {
    const v = (await api("state")).videos[0];
    if (v.ai.startsWith("Whisper")) break;
    if (v.status === "Failed" || v.ai.includes("failed")) throw Error(v.ai);
    await wait(1000);
  }
  const { cues } = await api("details/" + id);
  assert.ok(cues.length);
  const text = await api("text/" + id);
  assert.match(text, /sun|earth|star|year/i);
  assert.match(await api("srt/" + id), /00:00:\d\d,\d\d\d --> /);
  assert.match(await api("captions/" + id), /^WEBVTT/);
  const q = text.match(/sun|earth|star|year/i)[0];
  assert.ok((await api("search", { q })).hits.some((hit) => hit.video === id));
  console.log(
    "MP4 -> Whisper -> text, cues, SRT, VTT and timestamp search passed",
  );
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
