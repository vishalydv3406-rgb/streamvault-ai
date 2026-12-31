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
  writeFileSync("/tmp/device-ok", "passed");
} catch (e) {
  console.error(e);
  process.exit(1);
} finally {
  await browser.close();
}
process.exit(0);
