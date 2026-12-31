import { createHash, randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";

let writing = false;
const max = 64 * 1024 ** 2 + 501000;
export async function vault(req, res, path, check, send, client) {
  const capability = req.headers["x-archive"];
  check(/^[a-f0-9]{64}$/.test(capability || ""), "Missing vault key", 403);
  const prefix =
    "vault/" + createHash("sha256").update(capability).digest("hex") + "/";
  const { list, put, get, del } = client || (await import("@vercel/blob"));
  const id = path.slice("/vault/".length);
  if (path === "/vault" && req.method === "GET") {
    const { blobs } = await list({ prefix, limit: 128 });
    return send(
      blobs.map((b) => ({
        id: b.pathname.slice(prefix.length),
        size: b.size,
        created: b.uploadedAt,
      })),
    );
  }
  if (path === "/vault" && req.method === "PUT") {
    const size = Number(req.headers["content-length"]);
    check(
      Number.isSafeInteger(size) && size > 48 && size <= max,
      "Invalid archive size",
      413,
    );
    check(!writing, "Cloud upload busy. Retry shortly.", 429);
    writing = true;
    try {
      const { blobs, hasMore } = await list({ prefix: "vault/", limit: 128 });
      check(
        !hasMore &&
          blobs.length < 128 &&
          blobs.reduce((s, x) => s + x.size, size) <= 512 * 1024 ** 2,
        "Shared demo storage full",
        507,
      );
      check(
        blobs.filter((x) => x.pathname.startsWith(prefix)).length < 8,
        "Eight archives per vault",
        429,
      );
      const name = randomUUID() + ".svault";
      await put(prefix + name, req, {
        access: "private",
        addRandomSuffix: false,
        contentType: "application/octet-stream",
      });
      return send({ id: name });
    } finally {
      writing = false;
    }
  }
  check(/^[a-f0-9-]{36}\.svault$/.test(id), "Invalid archive", 400);
  if (req.method === "DELETE") {
    await del(prefix + id);
    return send({ ok: true });
  }
  check(req.method === "GET", "Invalid method", 405);
  const result = await get(prefix + id, { access: "private", useCache: false });
  check(result?.stream, "Archive unavailable", 404);
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Disposition", 'attachment; filename="lesson.svault"');
  return pipeline(result.stream, res);
}
