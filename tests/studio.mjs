import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
process.env.DATA_DIR = fs.mkdtempSync("test-vault-");
process.env.PORT = "4486";
await import("../server.js");
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "chrome" } : {},
);
let code = 1;
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 884 },
  });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => console.log(e.message));
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const snap = async (name) =>
    page.screenshot({
      path: process.env.DATA_DIR + "/" + name + ".png",
      fullPage: true,
    });
  console.log(process.env.DATA_DIR);
  await page.goto("http://127.0.0.1:4486");
  await page.getByText("Open transcription studio").waitFor();
  await snap("auth");
  await page.getByText("Open transcription studio").click();
  await page.locator(".lessons").waitFor();
  await snap("welcome");
  await page.getByText("Scope & closures", { exact: true }).click();
  await page.getByLabel("Search transcript").fill("closure");
  await page.locator(".hit").click();
  const player = page.locator("video");
  assert.ok((await player.evaluate((v) => v.currentTime)) >= 12);
  await page.getByLabel("Search transcript").fill("");
  await page.getByLabel("Playback speed").selectOption("1.5");
  assert.equal(await player.evaluate((v) => v.playbackRate), 1.5);
  await snap("player");
  await button("Set loop start");
  await player.evaluate((v) => {
    v.pause();
    v.currentTime = 20;
  });
  await button("Set loop end");
  await button("Stop loop");
  await button("Notes");
  await page.getByLabel("Note", { exact: true }).fill("Revise this closure");
  await button("Save note");
  await page.getByText("Revise this closure").waitFor();
  await page.reload();
  await page.getByText("Scope & closures", { exact: true }).click();
  await button("Notes");
  await page.getByText("Revise this closure").waitFor();
  await button("Edit note");
  await page.getByLabel("Note", { exact: true }).fill("Review the definition");
  await button("Save changes");
  await page.getByText("Review the definition").waitFor();
  const pending = page.waitForEvent("download");
  await button("Notes TXT");
  assert.match(
    fs.readFileSync(await (await pending).path(), "utf8"),
    /Review the definition/,
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await snap("mobile");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await button("New file");
  for (const title of ["Inside TCP", "Deadlock prevention"]) {
    await page.getByText(title, { exact: true }).click();
    await page.locator(".hit").first().waitFor();
    assert.equal(await page.locator(".hit").count(), 3);
    await button("New file");
  }
  console.log(
    "Samples, search, looping, speed, saved notes, export and mobile passed",
  );
  code = 0;
} finally {
  await browser.close();
  process.exitCode = code;
  if (!code) process.exit(0);
  setTimeout(() => process.exit(1), 200);
}
