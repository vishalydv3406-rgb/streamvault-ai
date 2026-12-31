// Docker release smoke test. Use a 6-minute PCM file without subtitle metadata.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync, statSync, writeFileSync } from "node:fs";
process.env.DATA_DIR = mkdtempSync("/tmp/device-test-");
process.env.PORT = "14550";
process.env.HOST = "127.0.0.1";
await import("../server.js");
const path = process.env.DATA_DIR + "/lecture.wav";
execFileSync("ffmpeg", [
  "-loglevel",
  "error",
  "-i",
  "voice-check.mp4",
  "-af",
  "apad",
  "-t",
  "360",
  "-ar",
  "48000",
  "-ac",
  "2",
  path,
]);
if (statSync(path).size <= 67108864) throw Error("Test must exceed hosted cap");
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  const page = await browser.newPage();
  page.on("console", (m) => console.log(m.text().slice(0, 300)));
  page.on("pageerror", (e) => console.log(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) console.log("HTTP", r.status(), r.url());
  });
  await page.goto("http://127.0.0.1:14550/local");
  await page.setInputFiles("input[type=file]", path, { timeout: 5000 });
  const result = await page.evaluate(async () => {
    const file =
      document.querySelector("input[type=file]").files[0] || window.testSource;
    return new Promise((resolve, reject) => {
      const w = new Worker("/engine/worker.js", { type: "module" });
      w.onerror = (e) => reject(Error(e.message));
      const timer = setTimeout(
        () => reject(Error("Inference timeout")),
        180000,
      );
      let count = 0,
        words = "";
      w.onmessage = ({ data: m }) => {
        if (m.type === "error") reject(Error(m.text));
        if (m.type === "chunk") {
          count++;
          words += m.rows.map((r) => r.text).join(" ");
          w.postMessage({ type: "saved" });
        }
        if (m.type === "done") {
          clearTimeout(timer);
          w.terminate();
          resolve({ count, words });
        }
      };
      w.postMessage({ file, offset: 0, language: "en" });
    });
  });
  console.log(result);
  if (result.count !== 15 || !result.words.trim())
    throw Error("Missing windows or words");
  // Exercise the actual player with spoken video at the beginning and after 05:00.
  const video = process.env.DATA_DIR + "/lecture.webm";
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=s=160x90:r=1:d=360",
    "-i",
    "voice-check.mp4",
    "-filter_complex",
    "[1:a]asplit[x][y];[y]adelay=314000:all=1[z];[x][z]amix=inputs=2:normalize=0,apad[out]",
    "-map",
    "0:v",
    "-map",
    "[out]",
    "-t",
    "360",
    "-c:v",
    "libvpx",
    "-c:a",
    "libopus",
    video,
  ]);
  const writes = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") writes.push(r.method());
  });
  async function choose() {
    await page.reload();
    await page.setInputFiles("input[type=file]", video);
    await page.getByLabel("Spoken language").selectOption("en");
  }
  const button = (name) => page.getByRole("button", { name, exact: true });
  await choose();
  await button("Transcribe").click();
  await page.locator(".hit").first().waitFor({ timeout: 120000 });
  await button("Pause").click();
  await choose();
  await button("Resume").click();
  await page
    .getByText("Transcript complete", { exact: true })
    .waitFor({ timeout: 120000 });
  const rows = await page.locator(".hit").allTextContents();
  console.log("Video rows", JSON.stringify(rows));
  if (
    !rows.some((x) => x.startsWith("00:05:")) ||
    !rows.some((x) => x.startsWith("00:00:")) ||
    writes.length
  )
    throw Error("Missing speech before or after resume, or unexpected upload");
  const term = (await page.locator(".hit span").last().innerText()).split(
    " ",
  )[0];
  await page.getByLabel("Search transcript").fill(term);
  await page.locator(".hit").last().click();
  if ((await page.locator("video").evaluate((v) => v.currentTime)) < 300)
    throw Error("Seek failed");
  for (const type of ["TXT", "SRT", "VTT"]) {
    const download = page.waitForEvent("download", { timeout: 5000 });
    await button(type).click();
    if (!statSync(await (await download).path()).size)
      throw Error("Empty export");
  }
  console.log("Video resume, search, seek and all exports passed");
  writeFileSync("/tmp/device-ok", "passed");
} catch (e) {
  console.error(e);
  process.exit(1);
} finally {
  await browser.close();
}
process.exit(0);
