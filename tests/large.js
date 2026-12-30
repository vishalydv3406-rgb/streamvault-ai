import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
process.env.DATA_DIR = fs.mkdtempSync("test-vault-large-");
process.env.PORT = "4479";
await import("../server.js");
const base = "http://127.0.0.1:4479/",
  start = performance.now();
let cookie = "";
async function request(url, data, hash) {
  let r = await fetch(base + url, {
    headers: { cookie, "x-vault": "1", "x-hash": hash || "" },
    method: hash ? "PUT" : data ? "POST" : "GET",
    body: hash ? data : JSON.stringify(data),
  });
  assert.ok(r.ok, url + " " + r.status);
  if (r.headers.has("set-cookie"))
    cookie = r.headers.get("set-cookie").split(";")[0];
  return r.json();
}
let user = { email: "benchmark@example.com", password: randomUUID() };
await request("register", user);
let source = fs.readFileSync("example/Scope & closures.mp4");
let size = 8 * 1024 ** 3,
  blank = Buffer.alloc(8 * 1024 ** 2),
  first = Buffer.alloc(blank.length);
source.copy(first);
first.writeUInt32BE(1, source.length);
first.write("free", source.length + 4);
first.writeBigUInt64BE(BigInt(size - source.length), source.length + 8);
const sha = (x) => createHash("sha256").update(x).digest("hex");
let meta = { title: "8 GiB padded MP4", size, fingerprint: sha(first) },
  hash = sha(blank);
let { id, chunk } = await request("upload", meta);
assert.equal(chunk, blank.length);
console.log(process.env.DATA_DIR, id);
for (let i = 0; i < size / chunk; i++) {
  if (i === 128) {
    cookie = "";
    await request("login", user);
    let resumed = await request("upload", meta);
    assert.equal(resumed.id, id);
    assert.equal(resumed.parts.length, i);
    for (let p of resumed.parts)
      assert.equal(p.hash, p.n ? hash : meta.fingerprint);
    console.log("Reconnected with fresh login, 128 parts verified");
  }
  await request(
    "part/" + id + "/" + i,
    i ? blank : first,
    i ? hash : meta.fingerprint,
  );
  if ((i + 1) % 128 === 0)
    console.log(
      (i + 1) / 128,
      "GiB",
      Math.round((performance.now() - start) / 1000),
      "s",
    );
}
await request("finish/" + id, {});
for (let i = 0; i < 400; i++) {
  let state = await request("state").catch(() => null);
  if (!state) {
    await new Promise((r) => setTimeout(r, 1000));
    continue;
  }
  let v = state.videos[0];
  if (v.status === "Failed") throw Error(v.error);
  if (v.status === "Ready") {
    assert.equal(
      fs.statSync(process.env.DATA_DIR + "/" + id + "/source").size,
      size,
    );
    console.log("Ready", v.levels, (performance.now() - start) / 1000);
    fs.rmSync(process.env.DATA_DIR + "/" + id, {
      recursive: true,
      force: true,
    });
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 1000));
}
process.exit(1);
