export async function api(
  path: string,
  data?: any,
  method = data ? "POST" : "GET",
) {
  let response = await fetch("/" + path, {
    method,
    headers: { "x-vault": "1", "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  let result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
async function hash(blob: Blob) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
    ),
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
export async function upload(
  file: File,
  signal: AbortSignal,
  report,
  restore = null,
) {
  let fingerprint = await hash(
    new Blob([
      file.name,
      String(file.size),
      file.slice(0, 65536),
      file.slice(-65536),
    ]),
  );
  let { id, chunk, parts } = await api("upload", {
    title: file.name.replace(/\.[^.]+$/, ""),
    size: file.size,
    fingerprint,
  });
  let done = new Map(parts.map((x) => [x.n, x.hash])),
    next = 0,
    sent = 0,
    started = performance.now();
  async function lane() {
    while (next * chunk < file.size) {
      signal.throwIfAborted();
      let n = next++,
        blob = file.slice(n * chunk, (n + 1) * chunk),
        digest = await hash(blob);
      if (done.has(n)) {
        if (done.get(n) !== digest)
          throw Error("Reselected file differs from previous upload");
        continue;
      }
      for (let attempt = 0; ; attempt++) {
        try {
          let r = await fetch("/part/" + id + "/" + n, {
            method: "PUT",
            body: blob,
            signal,
            headers: { "x-vault": "1", "x-hash": digest },
          });
          if (!r.ok) throw Error((await r.json()).error);
          break;
        } catch (e) {
          signal.throwIfAborted();
          if (attempt >= 8) throw e;
          report("Retrying part " + (n + 1));
          await new Promise((r) =>
            setTimeout(
              r,
              Math.min(15000, 500 * 2 ** attempt) + Math.random() * 400,
            ),
          );
        }
      }
      sent += blob.size;
      done.set(n, digest);
      let speed = sent / Math.max(0.1, (performance.now() - started) / 1000);
      report(
        Math.round((done.size / Math.ceil(file.size / chunk)) * 100) +
          "% · " +
          (speed / 1048576).toFixed(1) +
          " MB/s · " +
          Math.round(
            ((Math.ceil(file.size / chunk) - done.size) * chunk) / speed,
          ) +
          "s left",
      );
    }
  }
  await Promise.all([lane(), lane(), lane()]);
  signal.throwIfAborted();
  await api("finish/" + id, { restore });
}
