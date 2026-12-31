import { createHash, generateKeyPairSync, sign } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
export const { publicKey, privateKey } = generateKeyPairSync("ed25519");
export const endpoint =
  process.env.ENCODER_URL ||
  (process.env.RENDER ? "https://sv-inference-v3406.onrender.com" : "");
export async function remote(source, out, levels, audio, signal) {
  const sha = createHash("sha256");
  for await (const chunk of fs.createReadStream(source)) sha.update(chunk);
  const meta = JSON.stringify({ levels, audio, sha: sha.digest("hex") });
  const ts = String(Math.floor(Date.now() / 1000));
  const proof = sign(
    null,
    Buffer.from(ts + ".encode." + meta),
    privateKey,
  ).toString("base64");
  const response = await fetch(endpoint + "/encode", {
    method: "POST",
    headers: {
      "X-Job": meta,
      "X-Time": ts,
      "X-Proof": proof,
      "Content-Length": String(fs.statSync(source).size),
      "Content-Type": "application/octet-stream",
    },
    body: fs.createReadStream(source),
    duplex: "half",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(540000)]),
  });
  if (
    response.status !== 200 ||
    response.headers.get("content-type") !== "application/octet-stream"
  )
    throw Error("Encoder HTTP " + response.status);
  let header = Buffer.alloc(0),
    files,
    fd,
    left = 0;
  // File names and lengths precede concatenated bytes. Never extract arbitrary paths.
  try {
    for await (const buf of response.body) {
      let chunk = Buffer.from(buf);
      if (!files) {
        let newline = chunk.indexOf(10);
        header = Buffer.concat([
          header,
          newline < 0 ? chunk : chunk.subarray(0, newline),
        ]);
        if (header.length > 65536) throw Error("Invalid frame");
        if (newline < 0) continue;
        files = Object.entries(JSON.parse(header));
        if (
          !files.length ||
          files.length > 500 ||
          files.some(
            ([name, n]) =>
              !/^([\w-]+)\.(mp4|m4s|mpd|m3u8)$/.test(name) ||
              !Number.isSafeInteger(n) ||
              n <= 0,
          ) ||
          files.reduce((s, [, n]) => s + n, 0) > 268435456
        )
          throw Error("Invalid assets");
        chunk = chunk.subarray(newline + 1);
      }
      while (chunk.length) {
        if (!left) {
          const [name, n] = files.shift();
          fd = fs.openSync(path.join(out, name), "wx");
          left = n;
        }
        const n = fs.writeSync(fd, chunk, 0, Math.min(chunk.length, left));
        chunk = chunk.subarray(n);
        left -= n;
        if (!left) {
          fs.closeSync(fd);
          fd = undefined;
        }
      }
    }
    if (!files || files.length || left) throw Error("Incomplete encode");
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
