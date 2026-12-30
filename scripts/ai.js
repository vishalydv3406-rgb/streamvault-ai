import { spawn } from "node:child_process";
process.env.OLLAMA_URL ||= "http://127.0.0.1:11434";
process.env.CHAT_MODEL ||= "qwen3:4b";
let local;
async function online() {
  try {
    return (
      await fetch(process.env.OLLAMA_URL + "/api/tags", {
        signal: AbortSignal.timeout(1500),
      })
    ).ok;
  } catch {
    return false;
  }
}
if (
  !(await online()) &&
  /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.OLLAMA_URL)
) {
  local = spawn("ollama", ["serve"], {
    windowsHide: true,
    env: {
      ...process.env,
      OLLAMA_HOST: new URL(process.env.OLLAMA_URL).host,
      OLLAMA_NO_CLOUD: "1",
    },
    stdio: "ignore",
  });
  local.on("error", (e) => console.warn(e.message));
  process.on("exit", () => local.kill());
  process.on("SIGINT", () => process.exit());
  for (let n = 0; n < 20 && !(await online()); n++)
    await new Promise((r) => setTimeout(r, 500));
}
if (process.argv.includes("--test")) {
  process.env.DATA_DIR = "trial-ai";
  let { setCues, run } = await import("../db.js");
  let { parse, search } = await import("../search.js");
  let fs = await import("node:fs");
  run(
    "insert or replace into videos(id,owner,title) values('demo','local','JavaScript')",
  );
  setCues(
    "demo",
    parse(fs.readFileSync("example/Scope & closures.vtt", "utf8")),
    "Sample",
  );
  let result = await search("local", {
    q: "How can a function remember a variable after its parent returns?",
    ask: true,
  });
  console.log(
    result.answer,
    result.hits.map((x) => x.start),
  );
  process.exit(result.answer && result.hits[0]?.start === 12 ? 0 : 1);
} else await import("../server.js");
