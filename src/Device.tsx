import { Welcome, Notebook } from "./Studio";
import {
  NotebookPen,
  Captions,
  Repeat,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Plus,
} from "lucide-react";
import React, { useState, useRef, useEffect } from "react";
import {
  Laptop,
  Play,
  Pause,
  ArrowLeft,
  Download,
  CheckCircle,
  Search,
} from "lucide-react";

const clock = (s: number) => new Date(s * 1000).toISOString().slice(11, 19);
const stamp = (s: number) => new Date(s * 1000).toISOString().slice(11, 23);
const languages = {
  auto: "Detect language",
  en: "English",
  hi: "Hindi",
  ta: "Tamil",
  te: "Telugu",
  bn: "Bengali",
  mr: "Marathi",
  gu: "Gujarati",
  ur: "Urdu",
  es: "Spanish",
  fr: "French",
  de: "German",
  ja: "Japanese",
  zh: "Chinese",
  ko: "Korean",
  pt: "Portuguese",
  ar: "Arabic",
};
async function identity(file: File) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    await new Blob([
      String(file.size),
      ...[0, 0.25, 0.5, 0.75, 1].map((x) => {
        const a = Math.max(0, Math.floor(file.size * x) - 65536);
        return file.slice(a, a + 131072);
      }),
    ]).arrayBuffer(),
  );
  return [...new Uint8Array(hash)]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
async function cache(id: string, mode = "get", value?: any) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open("streamvault-local-1", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("transcripts");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  try {
    return await new Promise<any>((resolve, reject) => {
      const tx = db.transaction(
        "transcripts",
        mode === "get" ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("transcripts");
      const q =
        mode === "get"
          ? store.get(id)
          : mode === "delete"
            ? store.delete(id)
            : store.put(value, id);
      tx.oncomplete = () => resolve(q.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
function download(rows, name, format) {
  const sub = format === "srt";
  const time = (s) => (sub ? stamp(s).replace(".", ",") : stamp(s));
  const text =
    (format === "vtt" ? "WEBVTT\n\n" : "") +
    rows
      .map((x, i) =>
        format === "txt"
          ? x.text
          : (sub ? i + 1 + "\n" : "") +
            time(x.start) +
            " --> " +
            time(x.end) +
            "\n" +
            x.text +
            "\n",
      )
      .join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  link.download = name.replace(/\.[^.]*$/, "") + "." + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
const blank = { rows: [], end: 0, total: 0, done: false };
export default function Device({ initial = null, back = null }) {
  const [file, F] = useState<File>(initial),
    [lang, L] = useState("auto"),
    [src, U] = useState(""),
    [id, I] = useState(""),
    [job, J] = useState(blank),
    [status, S] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [q, Q] = useState(""),
    [pos, P] = useState(0);
  const [sample, setSample] = useState(null),
    [notes, showNotes] = useState(false),
    [loop, loopAt] = useState(null),
    [speed, rate] = useState(1),
    [follow, track] = useState(true);
  function open(next, rows = null) {
    if (!next) picker.current.value = "";
    setSample(rows);
    F(next);
    showNotes(false);
    loopAt(null);
    rate(1);
    track(true);
  }
  function go(time) {
    loopAt(null);
    player.current.currentTime = Math.max(0, time);
    player.current.play().catch(() => {});
  }
  const active = job.rows.find((x) => pos >= x.start && pos < x.end);
  const list = useRef(null);
  useEffect(() => {
    if (follow && !q && !notes && active) {
      const el = list.current?.querySelector(".selected");
      if (el)
        list.current.scrollTop = el.offsetTop - list.current.clientHeight / 3;
    }
  }, [active, follow, q, notes]);
  useEffect(() => {
    function shortcut(e) {
      if (
        !file ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target.closest("input,textarea,select,button,video,a")
      )
        return;
      const v = player.current;
      if (e.code === "Space") {
        e.preventDefault();
        if (v.paused) v.play().catch(() => {});
        else v.pause();
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        go(v.currentTime + (e.key === "ArrowLeft" ? -5 : 5));
      }
      if (e.key.toLowerCase() === "n") showNotes(true);
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [file]);
  const engine = useRef<Worker>(null),
    player = useRef<HTMLVideoElement>(null),
    picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    U(url);
    loopAt(null);
    rate(1);
    P(0);
    Q("");
    E("");
    I("");
    J(blank);
    let alive = true;
    S("Checking saved progress");
    identity(file)
      .then(async (hash) => {
        const key = hash + "-" + lang;
        const saved = sample
          ? {
              rows: sample,
              end: sample.at(-1).end,
              total: sample.at(-1).end,
              done: true,
            }
          : await cache(key);
        if (alive) {
          I(key);
          J(saved || blank);
          S(
            sample
              ? "Sample captions included"
              : saved?.done
                ? "Transcript complete"
                : saved
                  ? "Saved progress found"
                  : "Ready to transcribe",
          );
        }
      })
      .catch(() => {
        if (alive) E("Enable browser storage to resume transcripts.");
      });
    return () => {
      alive = false;
      engine.current?.terminate();
      engine.current = null;
      URL.revokeObjectURL(url);
    };
  }, [file, lang, sample]);
  function stop(text = "Paused. Completed sections are saved.") {
    engine.current?.terminate();
    engine.current = null;
    B(false);
    S(text);
  }
  function start() {
    if (!id || engine.current || job.done) return;
    B(true);
    E("");
    S("Starting local engine");
    const worker = new Worker("/engine/worker.js", { type: "module" });
    engine.current = worker;
    let current = job;
    function fail(message) {
      if (engine.current === worker) {
        stop("Stopped");
        E(message);
      }
    }
    worker.onerror = (e) =>
      fail(
        e.message || "Cannot load the local engine. Reconnect and try again.",
      );
    worker.onmessage = async ({ data: m }) => {
      if (worker !== engine.current) return;
      if (m.type === "error") return fail(m.text);
      if (m.type === "status") S(m.text);
      if (m.type === "duration") {
        current = { ...current, total: m.total };
        J(current);
      }
      if (m.type === "chunk") {
        const next = {
          rows: [...current.rows, ...m.rows],
          total: m.total,
          end: m.end,
          done: m.end >= m.total - 0.001,
        };
        try {
          await cache(id, "put", next);
        } catch {
          return fail(
            "Browser storage is full. Export the partial transcript and free space.",
          );
        }
        if (worker !== engine.current) return;
        current = next;
        J(next);
        worker.postMessage({ type: "saved" });
      }
      if (m.type === "done")
        stop(
          current.rows.length
            ? "Transcript complete"
            : "No speech detected. Try selecting the spoken language.",
        );
    };
    worker.postMessage({ file, language: lang, offset: job.end });
  }
  const hits = job.rows.filter((x) =>
    x.text.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <main className="device studio">
      <div className="row deviceTop">
        <strong className="logo">
          <i>
            <Play />
          </i>
          StreamVault
        </strong>
        <div className="row">
          {file && (
            <button disabled={busy} onClick={() => open(null)}>
              <Plus />
              New file
            </button>
          )}
          {back ? (
            <button onClick={back}>
              <ArrowLeft />
              Workspace
            </button>
          ) : (
            <a href="/">
              <ArrowLeft />
              Workspace
            </a>
          )}
        </div>
      </div>
      <input
        ref={picker}
        type="file"
        hidden
        accept="video/*,audio/*"
        onChange={(e) => {
          if (e.target.files[0]) open(e.target.files[0]);
        }}
      />
      {!file ? (
        <Welcome choose={() => picker.current.click()} open={open} />
      ) : (
        <div className="deviceGrid">
          <div>
            <video
              ref={player}
              playsInline
              controls
              src={src}
              onSeeked={(e) => P(e.currentTarget.currentTime)}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (loop?.end && v.currentTime >= loop.end)
                  v.currentTime = loop.start;
                P(v.currentTime);
              }}
            />
            <div className="row deck">
              <button aria-label="Back 5 seconds" onClick={() => go(pos - 5)}>
                <RotateCcw />
                5s
              </button>
              <button
                aria-label="Forward 5 seconds"
                onClick={() => go(pos + 5)}
              >
                <RotateCw />
                5s
              </button>
              <select
                aria-label="Playback speed"
                value={speed}
                onChange={(e) => {
                  player.current.playbackRate = +e.target.value;
                  rate(+e.target.value);
                }}
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
              <button
                aria-pressed={!!loop}
                onClick={() => {
                  if (!loop) loopAt({ start: pos });
                  else if (loop.end || pos <= loop.start + 0.25) loopAt(null);
                  else {
                    loopAt({ ...loop, end: pos });
                    player.current.currentTime = loop.start;
                    player.current.play().catch(() => {});
                  }
                }}
              >
                <Repeat />
                {!loop
                  ? "Set loop start"
                  : loop.end
                    ? "Stop loop"
                    : pos <= loop.start + 0.25
                      ? "Cancel start"
                      : "Set loop end"}
              </button>
            </div>
            {loop && (
              <p>
                From {clock(loop.start)}{" "}
                {loop.end
                  ? "to " + clock(loop.end)
                  : "· Seek forward in the player to set the end."}
              </p>
            )}
            <h2>{file.name}</h2>
            <p>{(file.size / 1048576).toFixed(1)} MiB</p>
            <div className="row">
              {!sample && (
                <select
                  aria-label="Spoken language"
                  disabled={busy}
                  value={lang}
                  onChange={(e) => L(e.target.value)}
                >
                  {Object.entries(languages).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
              {busy ? (
                <button onClick={() => stop()}>
                  <Pause />
                  Pause
                </button>
              ) : (
                !job.done && (
                  <button disabled={!id} className="primary" onClick={start}>
                    <Play />
                    {job.end ? "Resume" : "Transcribe"}
                  </button>
                )
              )}
              <button disabled={busy} onClick={() => picker.current.click()}>
                Change file
              </button>
            </div>
            <article>
              <div className="row" role="status">
                {job.done && <CheckCircle />}
                {status}
              </div>
              {!sample && <progress value={job.end} max={job.total || 1} />}
              <p>
                {clock(job.end)} / {clock(job.total)} processed
              </p>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              {!sample && (
                <>
                  <p>
                    Keep this tab open. You can watch while it works. After
                    reopening, select the same file and language to resume.
                    Progress saves every 24 seconds of audio.
                  </p>
                  <p>
                    Transcript text stays in this browser profile until deleted
                    or browser storage is cleared.
                  </p>
                </>
              )}
              <small>
                Space to play or pause · Arrow keys to seek · N for notes
              </small>
              {!sample && job.end > 0 && (
                <button
                  disabled={busy}
                  onClick={async () => {
                    if (
                      confirm(
                        "Erase this language's transcript and progress from this browser?",
                      )
                    ) {
                      await cache(id, "delete");
                      J(blank);
                      S("Ready to transcribe");
                    }
                  }}
                >
                  Clear saved transcript
                </button>
              )}
            </article>
          </div>
          <article className="deviceText">
            <div className="row">
              <button aria-pressed={!notes} onClick={() => showNotes(false)}>
                <Captions />
                Transcript
              </button>
              <button aria-pressed={notes} onClick={() => showNotes(true)}>
                <NotebookPen />
                Notes
              </button>
            </div>
            <div hidden={!notes}>
              {id && (
                <Notebook
                  key={id.split("-")[0]}
                  fileKey={id.split("-")[0]}
                  player={player}
                  go={go}
                  clock={clock}
                  cache={cache}
                  name={file.name}
                />
              )}
            </div>
            <div hidden={notes}>
              <div className="row export">
                <small>{job.rows.length} segments</small>
                {["txt", "srt", "vtt"].map((type) => (
                  <button
                    key={type}
                    disabled={!job.rows.length}
                    onClick={() => download(job.rows, file.name, type)}
                  >
                    <Download />
                    {type.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="row">
                <Search />
                <input
                  aria-label="Search transcript"
                  placeholder="Find a word or phrase"
                  value={q}
                  onChange={(e) => Q(e.target.value)}
                />
              </div>
              <div className="row sub">
                <small>
                  {q ? hits.length + " matches" : "Click a timestamp to play"}
                </small>
                <button aria-pressed={follow} onClick={() => track(!follow)}>
                  Follow {follow ? "on" : "off"}
                </button>
              </div>
              <div className="localRows" ref={list}>
                {hits.map((x, i) => (
                  <button
                    key={i}
                    className={
                      "hit " + (pos >= x.start && pos < x.end ? "selected" : "")
                    }
                    onClick={() => {
                      go(x.start);
                    }}
                  >
                    <em>{clock(x.start)}</em>
                    <span>{x.text}</span>
                  </button>
                ))}
                {!hits.length && (
                  <p>
                    {q
                      ? "No matches"
                      : "Timestamped text will appear here as each section finishes."}
                  </p>
                )}
              </div>
            </div>
          </article>
        </div>
      )}
    </main>
  );
}
