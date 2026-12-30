import { chromium } from "playwright";
import fs from "node:fs";
import { execFileSync as run } from "node:child_process";
import installer from "@ffmpeg-installer/ffmpeg";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const lessons = [
  [
    "JavaScript essentials",
    "Scope & closures",
    "Scope determines where a variable is available. A name declared inside a function stays local to that function.",
    "A closure lets a function keep access to variables from the surrounding scope, even after the outer function returns.",
    "For example, a counter can return an increment function. Every call updates the same private count.",
  ],
  [
    "Computer networks",
    "Inside TCP",
    "TCP delivers an ordered stream of bytes between two endpoints. Each connection maintains its own state.",
    "Sequence numbers identify byte positions. Acknowledgements tell the sender how much data has arrived in order.",
    "If a segment disappears, the sender can retransmit it. The receiver reorders the bytes before delivery.",
  ],
  [
    "Operating systems",
    "Deadlock prevention",
    "A deadlock occurs when tasks wait indefinitely for resources held by each other.",
    "Deadlock requires mutual exclusion, hold and wait, no preemption, and circular wait.",
    "To prevent circular wait, assign every lock a rank. Require all tasks to acquire locks in increasing order.",
  ],
];
fs.mkdirSync("example", { recursive: true });
for (const [i, [series, title, ...lines]] of lessons.entries()) {
  let vtt = "WEBVTT\n\n";
  for (let j = 0; j < 3; j++) {
    await page.setContent(
      '<body style="margin:0"><canvas width="1920" height="1080"></canvas></body>',
    );
    await page.evaluate(
      ({ i, j, title, series, line }) => {
        let c = document.querySelector("canvas").getContext("2d"),
          h = [256, 181, 22][i],
          g = c.createRadialGradient(1400, 520, 0, 1400, 520, 1250);
        g.addColorStop(0, "hsl(" + h + " 76% 32%)");
        g.addColorStop(1, "#090b1b");
        c.fillStyle = g;
        c.fillRect(0, 0, 1920, 1080);
        for (let n = 0; n < 240; n++) {
          c.beginPath();
          for (let x = -5; x < 1930; x += 4) {
            let t = n / 240,
              y =
                620 +
                170 * Math.cos(x / 211 + t * 3 + j) +
                260 * Math.sin(x / 330 - t * 3 + i) +
                t * 290;
            c.lineTo(x, y);
          }
          c.strokeStyle =
            "hsla(" +
            (h + 45 * Math.sin(n / 59)) +
            " 100% " +
            (60 + 25 * Math.sin(n / 30)) +
            "% / .72)";
          c.lineWidth = 1.8;
          c.stroke();
        }
        let shade = c.createLinearGradient(0, 0, 1750, 0);
        shade.addColorStop(0, "#060717e0");
        shade.addColorStop(1, "#06071700");
        c.fillStyle = shade;
        c.fillRect(0, 0, 1920, 1080);
        c.fillStyle = "white";
        c.font = "bold 34px Arial";
        c.fillText("0" + (i + 1) + "   /   " + series.toUpperCase(), 105, 160);
        c.font = "bold 130px Arial";
        c.fillText(title, 96, 337);
        c.font = "48px Arial";
        let s = "",
          y = 470;
        for (let w of line.split(" ")) {
          if (c.measureText(s + w).width > 970) {
            c.fillText(s, 105, y);
            y += 68;
            s = "";
          }
          s += w + " ";
        }
        c.fillText(s, 105, y);
      },
      { i, j, title, series, line: lines[j] },
    );
    await page.screenshot({ path: "example/frame.png" });
    run("powershell.exe", [
      "-NoProfile",
      "-Command",
      `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile((Join-Path (Get-Location) 'example/voice.wav')); $s.Speak('${lines[j]}'); $s.Dispose()`,
    ]);
    run(installer.path, [
      "-loglevel",
      "error",
      "-y",
      "-loop",
      "1",
      "-framerate",
      "24",
      "-i",
      "example/frame.png",
      "-i",
      "example/voice.wav",
      "-af",
      "apad",
      "-t",
      "12",
      "-c:v",
      "libx264",
      "-threads",
      "4",
      "-preset",
      "veryfast",
      "-tune",
      "stillimage",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "example/" + j + ".mp4",
    ]);
    let stamp = (n) => "00:00:" + String(n * 12).padStart(2, "0") + ".000";
    vtt += stamp(j) + " --> " + stamp(j + 1) + "\n" + lines[j] + "\n\n";
  }
  fs.writeFileSync(
    "example/list.txt",
    [0, 1, 2].map((n) => "file " + n + ".mp4").join("\n"),
  );
  run(installer.path, [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "concat",
    "-i",
    "example/list.txt",
    "-c",
    "copy",
    "example/" + title + ".mp4",
  ]);
  fs.writeFileSync("example/" + title + ".vtt", vtt);
}
await browser.close();
for (let f of ["frame.png", "voice.wav", "list.txt", "0.mp4", "1.mp4", "2.mp4"])
  fs.unlinkSync("example/" + f);
