import { chromium } from "playwright";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
process.env.DATA_DIR = fs.mkdtempSync("test-vault-");
process.env.PORT = "4478";
await import("../server.js");
const base = "http://127.0.0.1:4478";
let browser,
  code = 1;
try {
  browser = await chromium.launch(
    process.platform === "win32" ? { channel: "chrome" } : {},
  );
  let page = await browser.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => console.error("pageerror", e));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  page.on("response", (r) => {
    if (r.status() > 399) console.log(r.status(), r.url());
  });
  await page.goto(base);
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.fill("[type=email]", "first@example.com");
  await page.fill("[type=password]", "local-test-123");
  await button("Create account");
  await page.waitForSelector(".hero");
  await page.screenshot({ path: process.env.DATA_DIR + "/screen.png" });
  console.log("Account created");
  let cookie = (await page.context().cookies())
    .map((x) => x.name + "=" + x.value)
    .join("; ");
  async function api(route, data, extra = {}, expected = 200) {
    let raw = Buffer.isBuffer(data);
    let r = await fetch(base + "/" + route, {
      method: raw ? "PUT" : data ? "POST" : "GET",
      headers: { cookie, "x-vault": "1", ...extra },
      body: raw ? data : JSON.stringify(data),
    });
    assert.equal(r.status, expected, route);
    return r.json();
  }
  let h = (buf) => createHash("sha256").update(buf).digest("hex");
  let part = Buffer.alloc(8388608, 5),
    second = Buffer.from("end");
  let meta = {
    fingerprint: h(part),
    size: part.length + second.length,
    title: "Interrupted",
  };
  let { id } = await api("upload", meta);
  await api("part/" + id + "/0", part, { "x-hash": h(part) });
  await api("finish/" + id, {}, {}, 409);
  let resumed = await api("upload", meta);
  assert.equal(id, resumed.id);
  assert.equal(resumed.parts.length, 1);
  await api("part/" + id + "/1", second, { "x-hash": "invalid" }, 400);
  await api("part/" + id + "/1", second, { "x-hash": h(second) });
  console.log("Multipart recovery and checksum checks passed");
  await page
    .locator("input[multiple]")
    .setInputFiles("example/Scope & closures.mp4");
  for (let i = 0; i < 150; i++) {
    if ((await api("state")).videos.some((x) => x.status === "Ready")) break;
    await page.waitForTimeout(1000);
  }
  let video = (await api("state")).videos.find((x) => x.status === "Ready");
  assert.equal(JSON.parse(video.levels).length, 4);
  console.log("Four renditions ready");
  await api("media/" + video.id + "/manifest.mpd", undefined, {}, 403);
  let stranger = await fetch(base + "/register", {
    method: "POST",
    headers: { "x-vault": "1" },
    body: JSON.stringify({
      email: "other@example.com",
      password: "other-test",
    }),
  });
  await api(
    "details/" + video.id,
    undefined,
    { cookie: stranger.headers.get("set-cookie").split(";")[0] },
    404,
  );
  console.log("Isolation passed");
  await button("Library");
  await page.waitForSelector(".poster");
  await page.screenshot({ path: process.env.DATA_DIR + "/library.png" });
  await page.click(".poster");
  await page
    .locator('input[accept=".srt,.vtt"]')
    .setInputFiles("example/Scope & closures.vtt");
  await page.waitForSelector(".hit");
  await button("Library");
  await page.fill(".query input", "where are closures explained?");
  await page.press(".query input", "Enter");
  await page.locator(".hit").first().click();
  await page.waitForSelector("video");
  console.log(
    "Search jump",
    await page.locator("video").evaluate((v) => v.currentTime),
  );
  await page.waitForFunction(
    () => document.querySelector("video")?.readyState >= 2,
  );
  let pos = await page.locator("video").evaluate((v) => v.currentTime);
  assert.ok(pos >= 11.9 && pos < 13);
  await page.locator("video").evaluate((v) => v.play());
  await page.waitForFunction(
    () => document.querySelector("video").currentTime > 14,
  );
  await button("Save moment");
  await page.waitForSelector(".hit");
  await page.screenshot({ path: process.env.DATA_DIR + "/watch.png" });
  await page.locator("video").evaluate((v) => v.pause());
  await page.waitForTimeout(500);
  assert.ok(
    (await api("state")).videos.find((x) => x.id === video.id).watched > 0,
  );
  console.log("Playback, search, timestamp, notes and watch analytics passed");
  const media = base + "/media/" + video.id + "/";
  let playbackCookie = (await page.context().cookies(media))
    .map((x) => x.name + "=" + x.value)
    .join("; ");
  for (let f of [
    "master.m3u8",
    "manifest.mpd",
    "init-stream0.mp4",
    "chunk-stream0-00001.mp4",
  ]) {
    assert.equal(
      (await fetch(media + f, { headers: { cookie: playbackCookie } })).status,
      200,
    );
    assert.equal((await fetch(media + f, { headers: { cookie } })).status, 403);
  }
  async function loginAgain() {
    let r = await fetch(base + "/login", {
      method: "POST",
      headers: { "x-vault": "1" },
      body: JSON.stringify({
        email: "first@example.com",
        password: "local-test-123",
      }),
    });
    return r.headers.get("set-cookie").split(";")[0];
  }
  let two = await loginAgain(),
    three = await loginAgain();
  await api("play/" + video.id, {}, { cookie: two });
  await api("play/" + video.id, {}, { cookie: three }, 403);
  let device = (await api("state", undefined, { cookie: two })).sessions.find(
    (s) => s.current,
  );
  await api("revoke", { key: device.key });
  await api("state", undefined, { cookie: two }, 401);
  await api("play/" + video.id, {}, { cookie: three });
  console.log(
    "Manifest and segment authorization, device limits and revocation passed",
  );
  await api(
    "source/" + video.id,
    undefined,
    { cookie: stranger.headers.get("set-cookie").split(";")[0] },
    404,
  );
  await page.evaluate(() => {
    window.showSaveFilePicker = undefined;
  });
  await page
    .locator("summary")
    .filter({ hasText: "Encrypted backup" })
    .first()
    .click();
  const pass = page.locator("details input[type=password]");
  await pass.fill("restore-demo-pass");
  const download = page.waitForEvent("download");
  await button("Save backup");
  const file = process.env.DATA_DIR + "/restore.svault";
  await (await download).saveAs(file);
  await button("Uploads");
  await page
    .locator("summary")
    .filter({ hasText: "Restore encrypted backup" })
    .click();
  await page.locator('input[accept=".svault"]').setInputFiles(file);
  await pass.fill("wrong-secret-for-test");
  await button("Restore video");
  await page.getByText(/Incorrect passphrase/).waitFor();
  await pass.fill("restore-demo-pass");
  await button("Restore video");
  await page.getByText(/Restored to the encoding queue/).waitFor();
  const copy = (await api("state")).videos.find(
    (x) => x.title === video.title && x.id !== video.id,
  );
  const detail = await api("details/" + copy.id);
  assert.ok(
    detail.notes.some((x) => x.text === "Resume from backup" && x.start > 12),
  );
  assert.ok(detail.notes.some((x) => x.text === "Bookmark"));
  assert.deepEqual(detail.cues, (await api("details/" + video.id)).cues);
  console.log(
    "Archive isolation, wrong password and video metadata restore passed",
  );
  code = 0;
} catch (e) {
  console.error(e);
} finally {
  console.log(process.env.DATA_DIR);
  await browser?.close();
  process.exit(code);
}
