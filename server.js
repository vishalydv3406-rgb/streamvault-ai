import { sign as signRequest } from "node:crypto";
import { vault } from "./cloud/store.js";
const cloud = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
import { languages, speechEnabled } from "./speech.js";
import http from "node:http";
import { spawn } from "node:child_process";
import {
  randomUUID as uid,
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { root, one, all, run, chunk, setCues, transaction } from "./db.js";
import { parse, stamp, search, study } from "./search.js";
import "./worker.js";
import { publicKey, privateKey, endpoint } from "./remote.js";
let generating = false,
  requests = [];
async function generate(result, q, owner) {
  const now = Date.now();
  requests = requests.filter((r) => now - r.time < 3600000);
  if (
    generating ||
    requests.length >= 60 ||
    requests.filter((r) => r.owner === owner && now - r.time < 60000).length >=
      5
  ) {
    result.notice = "AI is busy. Showing matched excerpts.";
    return;
  }
  generating = true;
  requests.push({ time: now, owner });
  try {
    const body = JSON.stringify({
      question: q.slice(0, 220),
      evidence: result.hits
        .slice(0, 3)
        .map((x) => x.text)
        .join(" ")
        .slice(0, 850),
    });
    const ts = String(Math.floor(now / 1000));
    const proof = signRequest(
      null,
      Buffer.from(ts + "." + body),
      privateKey,
    ).toString("base64");
    const r = await fetch("https://sv-inference-v3406.onrender.com/answer", {
      method: "POST",
      headers: {
        "X-Time": ts,
        "X-Proof": proof,
        "Content-Type": "application/json",
      },
      body,
      signal: AbortSignal.timeout(95000),
      redirect: "error",
    });
    if (!r.ok) throw Error(String(r.status));
    const { answer } = await r.json();
    if (typeof answer !== "string" || !answer.trim()) throw Error("empty");
    result.answer = answer;
    result.model = "SmolLM2";
  } catch (e) {
    console.warn("Inference unavailable", e.message);
    result.notice = "AI unavailable. Showing matched excerpts.";
  } finally {
    generating = false;
  }
}
const samples = ["Deadlock prevention", "Inside TCP", "Scope & closures"];
const secret = randomBytes(32),
  derive = promisify(scrypt);
const sign = (s) => createHmac("sha256", secret).update(s).digest("hex");
const digest = (s) => createHash("sha256").update(s).digest("hex");
function check(ok, message = "Access denied", status = 403) {
  if (!ok) throw Object.assign(Error(message), { status });
}
const types = {
  html: "text/html; charset=utf-8",
  js: "application/javascript",
  css: "text/css",
  jpg: "image/jpeg",
  mp4: "video/mp4",
  m4s: "video/iso.segment",
  mpd: "application/dash+xml",
  m3u8: "application/vnd.apple.mpegurl",
  vtt: "text/vtt",
};
const hosted = Boolean(process.env.RENDER || process.env.DEMO_MODE);
const origin = process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL;
function capacity(owner, size) {
  if (!hosted) return;
  const stats = one(
    "select count(*) n,coalesce(sum(size),0) bytes from videos where owner=?",
    owner,
  );
  check(
    stats.n < 8 && stats.bytes + size <= 160 * 1024 ** 2,
    "Demo storage limit reached. Delete a video first.",
    429,
  );
  check(
    one("select count(*) n from videos").n < 80,
    "Server capacity reached. Try later.",
    503,
  );
}
let logins = 0;
setInterval(() => {
  logins = 0;
  if (hosted) {
    for (const v of all(
      "select id from videos where created<? and status!='Encoding'",
      Date.now() - 6 * 3600000,
    )) {
      transaction(() => {
        for (let table of ["parts", "plays", "notes", "slides", "cues"])
          run("delete from " + table + " where video=?", v.id);
        run("delete from videos where id=?", v.id);
      });
      fs.rm(path.join(root, v.id), { recursive: true, force: true }, () => {});
    }
    run(
      "delete from users where id not in (select owner from sessions) and id not in (select owner from videos)",
    );
  }
  run("delete from sessions where expires<?", Date.now());
}, 60000).unref();
http
  .createServer(async (req, res) => {
    try {
      const method = req.method,
        now = Date.now(),
        url = new URL(req.url, "http://localhost"),
        p = url.pathname;
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; media-src 'self' blob:; connect-src 'self' https://sv-lessons-v3406.onrender.com; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      );
      if (req.headers.origin)
        check(
          req.headers.origin === "http://" + req.headers.host ||
            req.headers.origin === origin ||
            (hosted && req.headers.origin === "https://" + req.headers.host),
        );
      check(["GET", "POST", "PUT", "DELETE"].includes(method));
      if (method !== "GET") check(req.headers["x-vault"] === "1");
      const send = (obj = { ok: true }) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(obj));
      };
      const file = (f) => {
        check(fs.existsSync(f), "File unavailable", 404);
        res.setHeader(
          "Content-Type",
          types[f.split(".").pop()] ||
            res.getHeader("Content-Type") ||
            "application/octet-stream",
        );
        const size = fs.statSync(f).size;
        const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
        let start = 0,
          end = size - 1;
        if (range) {
          start = Number(range[1]);
          end = range[2] ? Math.min(end, Number(range[2])) : end;
          if (start > end) {
            res.writeHead(416, { "Content-Range": "bytes */" + size });
            return res.end();
          }
          res.statusCode = 206;
          res.setHeader(
            "Content-Range",
            "bytes " + start + "-" + end + "/" + size,
          );
        }
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Length", end - start + 1);
        let stream = fs.createReadStream(f, { start, end });
        res.on("close", () => stream.destroy());
        stream.on("error", () => res.destroy());
        stream.pipe(res);
      };
      if (
        method === "GET" &&
        /^\/engine\/(?:whisper-tiny\/(?:onnx\/)?)?[\w.-]+\.(?:wasm|onnx|json|mjs|js)$/.test(
          p,
        )
      ) {
        res.setHeader("Cache-Control", "public, max-age=86400");
        res.setHeader(
          "Content-Type",
          p.endsWith(".wasm")
            ? "application/wasm"
            : p.endsWith(".mjs")
              ? "application/javascript"
              : p.endsWith(".json")
                ? "application/json"
                : "application/octet-stream",
        );
        return file("public" + p);
      }
      const lesson = /^\/studio-sample\/([012])\.(mp4|vtt)$/.exec(p);
      if (lesson && method === "GET") {
        const title = ["Scope & closures", "Inside TCP", "Deadlock prevention"][
          Number(lesson[1])
        ];
        return file("example/" + title + "." + lesson[2]);
      }
      if (p === "/local") return file("public/index.html");
      if (p === "/worker-key" && method === "GET") {
        res.setHeader("Content-Type", "text/plain");
        return res.end(publicKey.export({ type: "spki", format: "pem" }));
      }
      if (p === "/public-lessons.tar" && method === "GET") {
        res.setHeader("Content-Type", "application/x-tar");
        return file("public-lessons.tar");
      }
      if (p === "/healthz")
        return send({
          ok: one("select 1 ok").ok === 1,
          hosted,
          speechEnabled,
          remote: Boolean(endpoint),
          cloud,
          release: process.env.RENDER_GIT_COMMIT?.slice(0, 8),
        });
      if (["/", "/app.js", "/app.css"].includes(p))
        return file("public" + (p === "/" ? "/index.html" : p));
      const cookies = Object.fromEntries(
        (req.headers.cookie || "").split("; ").map((x) => x.split("=")),
      );
      const sid = digest(cookies.session || ""),
        user = one(
          "select users.* from users join sessions on users.id=sessions.owner where sessions.id=? and expires>?",
          sid,
          now,
        );
      const cookie = (name, value, scope, ttl) =>
        res.setHeader(
          "Set-Cookie",
          name +
            "=" +
            value +
            "; HttpOnly; SameSite=Strict; Path=" +
            scope +
            "; Max-Age=" +
            ttl +
            (hosted || origin?.startsWith("https:") ? "; Secure" : ""),
        );
      async function read(max) {
        let parts = [],
          size = 0;
        for await (let buf of req) {
          size += buf.length;
          check(size <= max, "Request too large", 413);
          parts.push(buf);
        }
        return Buffer.concat(parts);
      }
      let b = {};
      if (method === "POST") {
        try {
          b = JSON.parse(
            (await read(hosted ? 512000 : 8000000)).toString() || "{}",
          );
        } catch {
          check(false, "Invalid JSON", 400);
        }
        check(b && typeof b === "object", "Expected JSON object", 400);
      }
      if (method === "POST" && ["/register", "/login"].includes(p)) {
        check(++logins <= 30, "Wait one minute before retrying", 429);
        check(
          typeof b.email === "string" && typeof b.password === "string",
          "Email and password required",
          400,
        );
        let email = String(b.email).trim().toLowerCase(),
          password = String(b.password);
        check(
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
            password.length >= 8 &&
            password.length < 256,
          "Use a valid email and 8–255 character password",
          400,
        );
        let u = one("select * from users where email=?", email),
          id = u?.id || uid(),
          hash = await derive(password, id, 64);
        if (p === "/register") {
          if (hosted)
            check(
              one("select count(*) n from users").n < 500,
              "Demo account limit reached",
              429,
            );
          check(!u, "Account already exists", 409);
          run(
            "insert into users values(?,?,?)",
            id,
            email,
            hash.toString("hex"),
          );
        } else
          check(
            u && timingSafeEqual(hash, Buffer.from(u.hash, "hex")),
            "Invalid credentials",
          );
        let token = randomBytes(32).toString("hex");
        run(
          "insert into sessions values(?,?,?,?)",
          digest(token),
          id,
          now + 86400000,
          req.headers["user-agent"] || "Browser",
        );
        cookie("session", token, "/", 86400);
        return send();
      }
      check(user, "Sign in required", 401);
      let owner = user.id;
      if (p === "/voice-check" && method === "GET" && speechEnabled)
        return file("voice-check.mp4");
      if (p === "/demo-clip" && method === "GET") return file("demo-clip.mp4");
      if (p === "/vault" || p.startsWith("/vault/")) {
        check(
          cloud && req.headers["x-vault"] === "1",
          "Cloud storage unavailable",
          503,
        );
        try {
          return await vault(req, res, p, check, send);
        } catch (e) {
          if (res.headersSent) return res.destroy();
          if (e.status) throw e;
          check(
            false,
            "Cloud request failed. Keep your original and try again.",
            502,
          );
        }
      }
      if (p === "/logout" && method === "POST") {
        run("delete from sessions where id=?", sid);
        cookie("session", "", "/", 0);
        return send();
      }
      if (p === "/state") {
        let videos = all(
          `select v.*, (select count(*) from parts where video=v.id) as parts,
(select position from plays where video=v.id and started is not null order by updated desc limit 1) position,
(select count(*) from plays where video=v.id and started is not null) views,
(select sum(watched) from plays where video=v.id) watched,
(select avg(latency) from plays where video=v.id) latency,
(select sum(stalls) from plays where video=v.id) stalls
from videos v where owner=? order by created desc`,
          owner,
        );
        return send({
          videos,
          email: user.email,
          speechEnabled,
          cloud,
          chunk,
          workers: Number(process.env.WORKERS || 1),
          remote: Boolean(endpoint),
          events: all(
            "select * from events where owner=? order by created desc limit 50",
            owner,
          ),
          sessions: all(
            "select * from sessions where owner=? and expires>?",
            owner,
            now,
          ).map((s) => ({
            key: s.id.slice(0, 16),
            current: s.id === sid,
            device: s.device,
            expires: s.expires,
          })),
          models: !!process.env.OLLAMA_URL,
        });
      }
      if (p === "/revoke" && method === "POST") {
        run(
          "delete from sessions where owner=? and substr(id,1,16)=?",
          owner,
          b.key,
        );
        return send();
      }
      if (p === "/search" && method === "POST") {
        check(
          typeof b.q === "string" && b.q.length <= 1500,
          "Invalid query",
          400,
        );
        const result = await search(owner, b);
        if (
          process.env.RENDER &&
          b.ask &&
          b.cloud &&
          result.hits.length &&
          !result.answer
        )
          await generate(result, b.q, owner);
        return send(result);
      }
      if (p === "/samples" && method === "POST") {
        for (let f of fs
          .readdirSync("example")
          .filter(
            (x) =>
              x.endsWith(".mp4") &&
              fs.existsSync("example/" + x.slice(0, -4) + ".vtt"),
          )) {
          let title = f.slice(0, -4);
          if (
            one("select id from videos where owner=? and title=?", owner, title)
          )
            continue;
          capacity(owner, fs.statSync("example/" + f).size);
          let id = uid(),
            dir = path.join(root, id);
          fs.mkdirSync(dir);
          fs.copyFileSync("example/" + f, path.join(dir, "source"));
          run(
            "insert into videos(id,owner,title,size,created,status) values(?,?,?,?,?,'Queued')",
            id,
            owner,
            title,
            fs.statSync("example/" + f).size,
            Date.now(),
          );
          const cached = path.join("example", title);
          if (fs.existsSync(path.join(cached, "info.json"))) {
            const meta = JSON.parse(
              fs.readFileSync(path.join(cached, "info.json")),
            );
            const worker = uid();
            fs.cpSync(cached, path.join(dir, worker), { recursive: true });
            run(
              "update videos set status='Ready',progress=100,worker=?,duration=?,levels=? where id=?",
              worker,
              meta.duration,
              meta.levels,
              id,
            );
          }
          setCues(
            id,
            parse(fs.readFileSync("example/" + title + ".vtt", "utf8")),
            "Provided",
          );
        }
        return send();
      }
      if (p === "/upload" && method === "POST") {
        check(
          Number.isSafeInteger(b.size) &&
            b.size > 0 &&
            b.size <= (hosted ? 64 * 1024 ** 2 : 64 * 1024 ** 3) &&
            /^[a-f0-9]{64}$/.test(b.fingerprint),
          hosted ? "Demo limit is 64 MiB per video" : "Invalid file",
          400,
        );
        let v = one(
          "select * from videos where owner=? and fingerprint=? and size=? and status='Uploading'",
          owner,
          b.fingerprint,
          b.size,
        );
        let id = v?.id || uid();
        if (!v) {
          capacity(owner, b.size);
          fs.mkdirSync(path.join(root, id));
          run(
            "insert into videos(id,owner,title,size,created,fingerprint) values(?,?,?,?,?,?)",
            id,
            owner,
            String(b.title).slice(0, 150),
            b.size,
            now,
            b.fingerprint,
          );
        }
        return send({
          id,
          chunk,
          parts: all("select n,hash from parts where video=?", id),
        });
      }
      let [, action, id, name] = p.split("/"),
        v = one("select * from videos where owner=? and id=?", owner, id || "");
      check(v, "Video unavailable", 404);
      const dir = path.join(root, v.id),
        out = path.join(dir, v.worker || "");
      if (action === "source" && method === "GET") {
        check(
          v.status === "Ready" &&
            v.fingerprint &&
            v.size <= 67108864 &&
            req.headers["x-vault"] === "1",
        );
        res.setHeader("Content-Disposition", "attachment");
        res.setHeader("Cache-Control", "no-store");
        return file(path.join(dir, "source"));
      }
      if (action === "poster") return file(path.join(out, "poster.jpg"));
      if (action === "media") {
        let [play, mac] = (cookies.ticket || "").split(".");
        check(
          play &&
            mac === sign(play + id + sid) &&
            one(
              "select 1 from plays where id=? and session=? and video=? and expires>?",
              play,
              sid,
              id,
              now,
            ),
          "Playback expired",
        );
        check(/^[\w-]+\.(mpd|m3u8|m4s|mp4)$/.test(name));
        if (name === "sample.mp4" && !v.fingerprint && v.status === "Ready") {
          res.setHeader("Content-Type", "video/mp4");
          return file(path.join(dir, "source"));
        }
        return file(path.join(out, name));
      }
      if (action === "details")
        return send({
          cues: all(
            "select start,end,text from cues where video=? order by start",
            id,
          ),
          notes: all("select * from notes where video=? order by start", id),
        });
      if ((action === "text" || action === "srt") && method === "GET") {
        const rows = all(
          "select start,end,text from cues where video=? order by start",
          id,
        );
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="transcript.' +
            (action === "srt" ? "srt" : "txt") +
            '"',
        );
        const timestamp = (n) => stamp(n).replace(".", ",");
        return res.end(
          rows
            .map((r, i) =>
              action === "text"
                ? r.text
                : i +
                  1 +
                  "\n" +
                  timestamp(r.start) +
                  " --> " +
                  timestamp(r.end) +
                  "\n" +
                  r.text +
                  "\n",
            )
            .join("\n"),
        );
      }
      if (action === "captions" && method === "GET") {
        res.setHeader("Content-Type", "text/vtt; charset=utf-8");
        return res.end(
          "WEBVTT\n\n" +
            all("select * from cues where video=? order by start", id)
              .map(
                (r) =>
                  stamp(r.start) +
                  " --> " +
                  stamp(r.end) +
                  "\n" +
                  r.text.replace(/[<>]/g, "") +
                  "\n",
              )
              .join("\n"),
        );
      }
      if (action === "video" && method === "DELETE") {
        transaction(() => {
          for (let t of ["notes", "parts", "plays", "cues", "slides"])
            run("delete from " + t + " where video=?", id);
          run("delete from videos where id=?", id);
        });
        fs.rm(
          dir,
          { recursive: true, force: true, maxRetries: 10, retryDelay: 500 },
          (err) => {
            if (err) console.error(err.message);
          },
        );
        return send();
      }
      if (action === "part" && method === "PUT") {
        let n = Number(name);
        check(
          v.status === "Uploading" &&
            Number.isInteger(n) &&
            n >= 0 &&
            n < Math.ceil(v.size / chunk),
          "Invalid part",
          400,
        );
        let buf = await read(chunk),
          hash = digest(buf);
        check(
          buf.length === Math.min(chunk, v.size - n * chunk) &&
            hash === req.headers["x-hash"],
          "Part integrity check failed",
          400,
        );
        check(
          one("select status from videos where id=?", id)?.status ===
            "Uploading",
        );
        let old = one("select hash from parts where video=? and n=?", id, n);
        check(!old || old.hash === hash, "Conflicting upload", 409);
        if (!old) {
          fs.writeFileSync(path.join(dir, String(n)), buf);
          run("insert into parts values(?,?,?)", id, n, hash);
        }
        return send();
      }
      check(method === "POST", "Unknown route", 404);
      switch (action) {
        case "study": {
          const rows = all(
            "select start,text from cues where video=? order by start",
            id,
          );
          check(rows.length, "Import timed captions first.", 400);
          try {
            return send(await study(rows));
          } catch {
            check(
              false,
              "Could not generate a guide. Check your local model.",
              503,
            );
          }
          break;
        }
        case "finish":
          check(
            one("select count(*) n from parts where video=?", id).n ===
              Math.ceil(v.size / chunk),
            "Parts missing",
            409,
          );
          if (b.restore) {
            const { cues, notes, position } = b.restore;
            check(
              v.status === "Uploading" &&
                Array.isArray(cues) &&
                Array.isArray(notes) &&
                cues.length + notes.length <= 5000,
              "Invalid backup",
              400,
            );
            const valid = (x) => Number.isFinite(x) && x >= 0 && x < 1e7;
            check(
              valid(position) &&
                [...cues, ...notes].every(
                  (r) => valid(r?.start) && typeof r.text === "string",
                ) &&
                cues.every((r) => valid(r.end) && r.end > r.start),
              "Invalid timestamps",
              400,
            );
            transaction(() => {
              for (const r of cues)
                run(
                  "insert into cues values(?,?,?,?)",
                  id,
                  r.start,
                  r.end,
                  r.text,
                );
              if (cues.length)
                run("update videos set ai='Restored' where id=?", id);
              for (const r of [
                ...notes,
                { start: position, text: "Resume from backup" },
              ])
                run(
                  "insert into notes values(?,?,?,?)",
                  uid(),
                  id,
                  r.start,
                  r.text.slice(0, 3000),
                );
              run("update videos set status='Queued' where id=?", id);
            });
            break;
          }
          run(
            "update videos set status='Queued' where id=? and status='Uploading'",
            id,
          );
          break;
        case "retry":
          run(
            "update videos set status='Queued',attempts=0 where id=? and status='Failed'",
            id,
          );
          break;
        case "transcribe": {
          check(
            speechEnabled &&
              v.fingerprint &&
              v.status === "Ready" &&
              languages.includes(b.language),
            "Speech recognition unavailable",
            400,
          );
          check(
            !v.ai.startsWith("Queued:") &&
              v.ai !== "Transcribing" &&
              v.ai !== "No audio track",
            "Cannot start speech task",
            409,
          );
          check(
            v.ai !== "Provided" && v.ai !== "Restored",
            "Your imported transcript is protected",
            409,
          );
          run("update videos set ai=? where id=?", "Queued:" + b.language, id);
          break;
        }
        case "captions": {
          let rows = parse(String(b.text));
          check(
            rows.length && rows.every((x) => x.start < v.duration),
            "Check subtitle format and timing",
            400,
          );
          setCues(id, rows, "Provided");
          break;
        }
        case "note":
          check(b.start >= 0 && b.start <= v.duration);
          run(
            "insert into notes values(?,?,?,?)",
            uid(),
            id,
            b.start,
            String(b.text).slice(0, 3000),
          );
          break;
        case "remove":
          run("delete from notes where video=? and id=?", id, b.key);
          break;
        case "play": {
          check(v.status === "Ready");
          let count = one(
            "select count(distinct session) n from plays join videos on video=videos.id join sessions on session=sessions.id where videos.owner=? and plays.expires>? and session!=? and updated>?",
            owner,
            now,
            sid,
            now - 30000,
          ).n;
          if (count >= 2) {
            run(
              "insert into events values(?,?,?)",
              owner,
              now,
              "Playback denied. Two other sessions were active in the last 30 seconds.",
            );
            check(false, "Two devices already playing");
          }
          let key = uid();
          run(
            "insert into plays(id,video,session,expires,updated) values(?,?,?,?,?)",
            key,
            id,
            sid,
            now + 300000,
            now,
          );
          cookie(
            "ticket",
            key + "." + sign(key + id + sid),
            "/media/" + id + "/",
            300,
          );
          const index = samples.indexOf(v.title);
          const cdn =
            process.env.RENDER && !v.fingerprint && index >= 0
              ? "https://sv-lessons-v3406.onrender.com/lessons-v1/" +
                index +
                "/"
              : null;
          return send({ key, cdn, levels: JSON.parse(v.levels) });
        }
        case "beat": {
          let row = one(
            "select * from plays where id=? and session=? and video=? and expires>?",
            b.key,
            sid,
            id,
            now,
          );
          check(row, "Playback expired");
          check(
            Number.isFinite(b.position) &&
              b.position >= 0 &&
              b.position <= v.duration + 3,
          );
          let delta = Math.max(
            0,
            Math.min(+b.watched || 0, (now - row.updated) / 1000 + 1, 15),
          );
          run(
            "update plays set expires=?,updated=?,position=?,watched=watched+?,started=coalesce(started,?),latency=coalesce(latency,?),stalls=max(stalls,?) where id=?",
            now + 300000,
            now,
            b.position,
            delta,
            b.started ? now : null,
            b.latency || null,
            b.stalls || 0,
            b.key,
          );
          cookie(
            "ticket",
            b.key + "." + sign(b.key + id + sid),
            "/media/" + id + "/",
            300,
          );
          break;
        }
        default:
          check(false, "Not found", 404);
      }
      send();
    } catch (e) {
      if (!e.status) console.error(e);
      res.writeHead(e.status || 500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: e.status ? e.message : "Server error" }));
    }
  })
  .listen(
    Number(process.env.PORT || 4390),
    process.env.HOST || "127.0.0.1",
    () => {
      const url = "http://127.0.0.1:" + (process.env.PORT || 4390);
      console.log("StreamVault listening on " + url);
      if (process.platform === "win32" && process.env.OPEN_BROWSER === "1")
        spawn("explorer.exe", [url], { windowsHide: true });
    },
  );
