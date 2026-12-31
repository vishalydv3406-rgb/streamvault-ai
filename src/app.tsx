import { Signal } from "./Studio";
import Device from "./Device";
import { Cloud, archive } from "./Cloud";
import { Backup } from "./Backup";
import React, { useState as state, useRef, useEffect as effect } from "react";
import { createRoot } from "react-dom/client";
import {
  Play,
  Library,
  Search,
  UploadCloud,
  ChartNoAxesCombined,
  ShieldCheck,
  Cpu,
  LogOut,
  Plus,
  Trash2,
  ArrowRight,
  Bookmark,
  Clock,
  FileText,
  Pause,
  FolderOpen,
  Check,
  Captions,
  Sparkles,
  X,
  RefreshCw,
  Download,
  Film,
  Layers,
  ArrowLeft,
  Activity,
  ChevronRight,
  LockKeyhole,
} from "lucide-react";
import { api, upload } from "./api";
import { attach } from "./stream";
import Study from "./Study";
import "./style.css";
import "./studio.css";
const nav = [
  ["Library", Library],
  ["Search", Search],
  ["Uploads", UploadCloud],
  ["Analytics", ChartNoAxesCombined],
  ["Workers", Cpu],
  ["Security", ShieldCheck],
];
const time = (n) =>
  [Math.floor(n / 3600) || null, Math.floor(n / 60) % 60, Math.floor(n % 60)]
    .filter((x) => x !== null)
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
const bytes = (n) =>
  n > 1024 ** 3
    ? (n / 1024 ** 3).toFixed(2) + " GB"
    : (n / 1048576).toFixed(1) + " MB";
const logo = (
  <div className="logo">
    <i>
      <Play fill="white" size={19} />
    </i>
    StreamVault <small>AI</small>
  </div>
);
const hosted = !["localhost", "127.0.0.1"].includes(location.hostname);
function Auth({ refresh }) {
  let [login, toggle] = state(false),
    [error, fail] = state("");
  return (
    <div className="auth">
      <section>
        {logo}
        <div className="tag">PRIVATE VIDEO WORKSPACE</div>
        <h1>
          Find the moment
          <br />
          that matters.
        </h1>
        <p>
          Upload lectures, search their transcripts and jump straight to the
          explanation.
        </p>
        <a href="/local" className="openStudio">
          <Captions />
          Open transcription studio <ArrowRight />
        </a>
        <Signal />
      </section>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api(
              login ? "login" : "register",
              Object.fromEntries(new FormData(e.currentTarget)),
            );
            refresh();
          } catch (e) {
            fail(e.message);
          }
        }}
      >
        {!login && (
          <>
            <button
              type="button"
              className="primary"
              onClick={async (e) => {
                const btn = e.currentTarget;
                btn.disabled = true;
                try {
                  await api("register", {
                    email: crypto.randomUUID() + "@guest.invalid",
                    password: crypto.randomUUID(),
                  });
                  await api("samples", {});
                  refresh();
                } catch (e) {
                  fail(e.message);
                  btn.disabled = false;
                }
              }}
            >
              Explore sample lessons <Play />
            </button>
            <p>Temporary guest workspace. No email required.</p>
          </>
        )}
        <h2>{login ? "Welcome back" : "Create your workspace"}</h2>
        <p>
          {login
            ? "Sign in to your private library."
            : hosted
              ? "Public demo. Use test data only. Uploads expire within six hours and may disappear on restart."
              : "Your videos stay on this server."}
        </p>
        <label>
          Email address
          <input
            required
            type="email"
            name="email"
            placeholder="you@example.com"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            required
            minLength={8}
            placeholder="At least 8 characters"
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary">
          {login ? "Sign in" : "Create account"} <ArrowRight />
        </button>
        <button
          type="button"
          onClick={() => {
            toggle(!login);
            fail("");
          }}
        >
          {login ? "Create a new account" : "Already registered? Sign in"}
        </button>
      </form>
    </div>
  );
}
function Finder({ open, id, initial = "", ask = false }) {
  let [result, set] = state(null),
    [q, Q] = state(initial),
    [cloud, Cloud] = state(false),
    [busy, B] = state(false);
  async function find() {
    if (!q.trim() || busy) return;
    B(true);
    try {
      set(await api("search", { q, video: id, ask, cloud }));
    } finally {
      B(false);
    }
  }
  effect(() => {
    if (initial) find();
  }, []);
  return (
    <>
      <form
        className="row query"
        onSubmit={(e) => {
          e.preventDefault();
          find();
        }}
      >
        <Search />
        <input
          value={q}
          onChange={(e) => Q(e.target.value)}
          placeholder={
            ask ? "Ask about this video…" : "Where are closures explained?"
          }
        />
        <button disabled={busy} className="primary">
          {busy
            ? cloud
              ? "Asking AI..."
              : "Searching..."
            : ask
              ? "Ask"
              : "Search"}
        </button>
      </form>
      {hosted && ask && (
        <label>
          <input
            type="checkbox"
            checked={cloud}
            onChange={(e) => Cloud(e.target.checked)}
          />{" "}
          Ask SmolLM2 using your question and up to three matching excerpts. The
          free worker may take a minute to wake.
        </label>
      )}
      {result ? (
        <>
          <p>
            {result.semantic ? "Model-assisted search" : "Keyword search"} ·{" "}
            {result.hits.length} matches
          </p>
          {result.notice && <p>{result.notice}</p>}
          {result.answer && (
            <article>
              {result.model && (
                <p>{result.model} draft. Check against the captions below.</p>
              )}
              {result.answer}
            </article>
          )}
          {!result.hits.length && (
            <p>
              No matching caption evidence. Try a different term or add
              subtitles.
            </p>
          )}
          {result.hits.map((x, i) => (
            <button
              className="hit"
              key={i}
              onClick={() => open(x.video, x.start)}
            >
              <em>
                {ask ? "[" + (i + 1) + "] " : ""}
                {time(x.start)}
              </em>
              <span>
                <strong>
                  {x.title} � {x.kind}
                </strong>
                {x.text}
              </span>
            </button>
          ))}
        </>
      ) : (
        <p>
          {ask
            ? "Answers use matching captions. Without a connected language model, you’ll see direct excerpts."
            : "Search across all captioned videos in your workspace."}
        </p>
      )}
    </>
  );
}
function Watch({ v, at, user, refresh, speechEnabled }) {
  const [lang, language] = state("auto"),
    [term, filterText] = state("");
  const processing = v.ai === "Transcribing" || v.ai.startsWith("Queued:");
  let ref = useRef(null),
    quality = useRef(-1),
    [tab, T] = state("Transcript"),
    [data, D] = state({ cues: [], notes: [] }),
    [pos, P] = state(at),
    [level, L] = state(0),
    [edge, Edge] = state(false),
    [error, E] = state(""),
    [speed, S] = state(1);
  let id = v.id,
    levels = JSON.parse(v.levels);
  async function load() {
    D(await api("details/" + id));
  }
  function jump(_, n) {
    ref.current.currentTime = n;
    ref.current.play().catch(() => {});
  }
  effect(() => {
    let active = true;
    api("details/" + id).then((result) => {
      if (active) D(result);
    });
    return () => {
      active = false;
    };
  }, [id, v.ai]);
  effect(() => {
    let el = ref.current,
      closed = false,
      dispose,
      timer,
      played = 0,
      prev = 0,
      stalls = 0,
      latency = null,
      request = 0,
      started = false,
      last = 0;
    api("play/" + id, {})
      .then(({ key, cdn }) => {
        if (closed) return;
        dispose = attach(
          el,
          "/media/" + id + "/",
          at,
          quality,
          L,
          E,
          !v.fingerprint,
          cdn,
          Edge,
        );
        function beat() {
          let watched = played;
          played = 0;
          api("beat/" + id, {
            key,
            position: el.currentTime,
            watched,
            started,
            latency,
            stalls,
          }).catch((e) => {
            if (!closed) {
              el.pause();
              E(e.message);
            }
          });
        }
        el.onplay = () => {
          if (!request) request = performance.now();
        };
        el.onplaying = () => {
          started = true;
          if (!latency && request)
            latency = Math.round(performance.now() - request);
          last = performance.now();
          beat();
        };
        el.onwaiting = () => {
          if (started) stalls++;
        };
        el.ontimeupdate = () => {
          let n = el.currentTime,
            delta = n - prev,
            now = performance.now();
          if (!el.seeking && delta > 0 && delta < 2)
            played += Math.min(delta / el.playbackRate, (now - last) / 1000);
          last = now;
          prev = n;
          P(n);
        };
        el.onpause = () => {
          if (started) beat();
        };
        timer = setInterval(() => {
          if (!el.paused) beat();
        }, 7000);
        window.addEventListener("pagehide", beat);
        let clear = dispose;
        dispose = () => {
          window.removeEventListener("pagehide", beat);
          if (started) beat();
          el.onpause =
            el.ontimeupdate =
            el.onplay =
            el.onplaying =
            el.onwaiting =
              null;
          clear();
        };
      })
      .catch((e) => E(e.message));
    return () => {
      closed = true;
      clearInterval(timer);
      dispose?.();
    };
  }, [id]);
  let chapters = data.cues.filter(
    (x, i) =>
      !i ||
      data.cues.length < 10 ||
      Math.floor(x.start / 120) !== Math.floor(data.cues[i - 1].start / 120),
  );
  return (
    <div className="watch">
      <div>
        <div className="screen">
          <video controls ref={ref} poster={"/poster/" + id} playsInline>
            {data.cues.length > 0 && (
              <track
                key={v.ai + data.cues.length}
                default
                kind="subtitles"
                label="Transcript"
                src={"/captions/" + id + "?n=" + data.cues.length}
              />
            )}
          </video>
          <small
            style={{
              top: Math.floor(pos / 15) % 2 ? "65%" : "12%",
              left: Math.floor(pos / 30) % 2 ? "12%" : "65%",
            }}
          >
            {user.slice(0, 2)}••• / {id.slice(0, 6)}
          </small>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="row tools">
          {edge && <span>Lesson CDN</span>}
          <select
            disabled={level < 0}
            aria-label="Quality"
            onChange={(e) => (quality.current = +e.target.value)}
          >
            <option value="-1">
              {level < 0 ? "Sample MP4" : "Auto / " + levels[level] + "p"}
            </option>
            {levels.map((x, i) => (
              <option key={i} value={i}>
                {x}p
              </option>
            ))}
          </select>
          <select
            aria-label="Playback speed"
            value={speed}
            onChange={(e) => {
              ref.current.playbackRate = +e.target.value;
              S(+e.target.value);
            }}
          >
            {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((x) => (
              <option key={x} value={x}>
                {x}×
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              api("note/" + id, { start: pos, text: "Bookmark" }).then(load);
              T("Notes");
            }}
          >
            <Bookmark />
            Save moment
          </button>
        </div>
        <h2>{v.title}</h2>
        {v.fingerprint && v.size <= 67108864 && (
          <Backup video={v} position={pos} refresh={refresh} />
        )}
        <p>
          {time(v.duration)} · {v.views} plays · {v.ai}
        </p>
        <div className="row">
          <label className="btn">
            <Captions />
            Import SRT / VTT
            <input
              hidden
              type="file"
              accept=".srt,.vtt"
              onChange={async (e) => {
                let file = e.target.files[0];
                if (file) {
                  await api("captions/" + id, { text: await file.text() });
                  await load();
                  refresh();
                }
              }}
            />
          </label>
          {!!data.cues.length && (
            <>
              <a download={v.title + ".txt"} href={"/text/" + id}>
                <Download /> TXT
              </a>
              <a download={v.title + ".srt"} href={"/srt/" + id}>
                <Download /> SRT
              </a>
              <a download={v.title + ".vtt"} href={"/captions/" + id}>
                <Download /> VTT
              </a>
            </>
          )}
        </div>
      </div>
      <article className="panel">
        <div className="tabs">
          {["Transcript", "Chapters", "Ask", "Notes", "Study"].map((t) => (
            <button
              key={t}
              className={tab === t ? "selected" : ""}
              onClick={() => T(t)}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === "Study" ? (
          <Study id={id} clock={time} seek={jump} />
        ) : tab === "Ask" ? (
          <Finder ask id={id} open={jump} />
        ) : tab === "Notes" ? (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                let f = e.currentTarget;
                await api("note/" + id, { text: f.note.value, start: pos });
                f.reset();
                load();
              }}
            >
              <input
                name="note"
                placeholder={"Add note at " + time(pos)}
                required
              />
              <button>
                <Plus />
                Save note
              </button>
            </form>
            {data.notes.map((x) => (
              <div className="row" key={x.id}>
                <button className="hit" onClick={() => jump(id, x.start)}>
                  <em>{time(x.start)}</em>
                  {x.text}
                </button>
                <button
                  aria-label="Delete note"
                  onClick={() => api("remove/" + id, { key: x.id }).then(load)}
                >
                  <X />
                </button>
              </div>
            ))}
          </>
        ) : (
          <>
            {tab === "Chapters" && <p>Sections by time · Opening lines</p>}
            {!data.cues.length && (
              <p role="status">
                {processing
                  ? v.ai === "Transcribing"
                    ? "Converting audio to text. The transcript will appear here automatically."
                    : "Transcript queued. You can watch while it processes."
                  : v.ai +
                    ". " +
                    (v.ai === "No audio track"
                      ? "This file has no audio stream."
                      : "Try a language below or import SRT / VTT.")}
              </p>
            )}
            {tab === "Transcript" &&
              speechEnabled &&
              v.fingerprint &&
              !processing &&
              !["No audio track", "Provided", "Restored"].includes(v.ai) && (
                <div className="row">
                  <select
                    aria-label="Speech language"
                    value={lang}
                    onChange={(e) => language(e.target.value)}
                  >
                    {Object.entries({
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
                    }).map(([code, label]) => (
                      <option value={code} key={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={async () => {
                      await api("transcribe/" + id, { language: lang });
                      refresh();
                    }}
                  >
                    Transcribe again
                  </button>
                </div>
              )}
            {tab === "Transcript" && data.cues.length > 0 && (
              <input
                aria-label="Find in transcript"
                placeholder="Find in transcript"
                value={term}
                onChange={(e) => filterText(e.target.value)}
              />
            )}
            {(tab === "Chapters"
              ? chapters
              : data.cues.filter((x) =>
                  x.text.toLowerCase().includes(term.toLowerCase()),
                )
            ).map((x, i) => (
              <button
                key={i}
                className={
                  "hit " + (pos >= x.start && pos < x.end ? "selected" : "")
                }
                onClick={() => jump(id, x.start)}
              >
                <em>{time(x.start)}</em>
                {x.text}
              </button>
            ))}
          </>
        )}
      </article>
    </div>
  );
}
function App() {
  const [localFile, local] = state(null);
  let [d, set] = state(undefined),
    [page, go] = state("Library"),
    [selected, V] = state(null),
    [jobs, J] = state({}),
    [error, E] = state(""),
    [q, Q] = state(""),
    [filter, F] = state(""),
    [drag, G] = state(false);
  const [cloudKey, unlock] = state(""),
    [version, bump] = state(0),
    [sync, report] = state("");
  const pending = useRef(Promise.resolve());
  effect(() => {
    unlock("");
    report("");
  }, [d?.email]);
  let picker = useRef(null);
  async function refresh() {
    try {
      set(await api("state"));
    } catch (e) {
      if (e.message === "Sign in required") set(null);
      else E(e.message);
    }
  }
  effect(() => {
    refresh();
    let handle = (e) => E(e.reason?.message || "Request failed");
    window.addEventListener("unhandledrejection", handle);
    return () => window.removeEventListener("unhandledrejection", handle);
  }, []);
  effect(() => {
    if (d) {
      let t = setInterval(refresh, 3000);
      return () => clearInterval(t);
    }
  }, [!!d]);
  if (localFile) return <Device initial={localFile} back={() => local(null)} />;
  if (d === undefined) return <p>Opening workspace…</p>;
  if (!d) return <Auth refresh={refresh} />;
  let videos = d.videos,
    ready = videos.filter((v) => v.status === "Ready"),
    v = videos.find((x) => x.id === selected?.id),
    sum = (k) => videos.reduce((n, x) => n + (x[k] || 0), 0);
  function navTo(p) {
    V(null);
    go(p);
    Q("");
    F("");
    E("");
  }
  function open(id, at = 0) {
    V({ id, at });
    go("Player");
  }
  async function add(file) {
    let c = new AbortController(),
      key = file.name + file.size;
    const change = (text, active = true) =>
      J((old) => ({ ...old, [key]: { file, c, text, active } }));
    change("Checking file…");
    try {
      await upload(file, c.signal, change);
      if (cloudKey) {
        report("Encrypting and saving to private storage. Keep this tab open.");
        pending.current = pending.current
          .then(async () => {
            await archive(file, cloudKey);
            report("Cloud backup saved for " + file.name);
            bump((n) => n + 1);
          })
          .catch((e) =>
            report("Cloud backup failed for " + file.name + ". " + e.message),
          );
      }
      J((old) => {
        let copy = { ...old };
        delete copy[key];
        return copy;
      });
    } catch (e) {
      change(c.signal.aborted ? "Paused" : e.message, false);
      c.abort();
    } finally {
      refresh();
    }
  }
  async function files(list) {
    list = Array.from(list);
    navTo("Uploads");
    if (hosted) {
      for (const f of list) {
        const large =
          f.size > 67108864 ||
          (await new Promise((resolve) => {
            const el = document.createElement("video"),
              url = URL.createObjectURL(f);
            const done = (result) => {
              clearTimeout(timer);
              URL.revokeObjectURL(url);
              resolve(result);
            };
            const timer = setTimeout(() => done(true), 8000);
            el.preload = "metadata";
            el.onloadedmetadata = () =>
              done(
                el.duration > 300 || el.videoWidth * el.videoHeight > 2073600,
              );
            el.onerror = () => done(true);
            el.src = url;
          }));
        if (large) {
          if (list.length === 1) local(f);
          else
            E(
              "For long lectures choose one file at a time in On this device. No files sent.",
            );
          return;
        }
      }
    }
    for (let file of list) if (!jobs[file.name + file.size]?.active) add(file);
  }
  async function remove(x) {
    if (
      confirm(
        "Delete " +
          x.title +
          " from this workspace? Separate backups are unaffected.",
      )
    ) {
      await api("video/" + x.id, undefined, "DELETE");
      refresh();
    }
  }
  const samples = (
    <button
      onClick={async () => {
        await api("samples", {});
        refresh();
        navTo("Workers");
      }}
    >
      <Layers />
      Load sample lessons
    </button>
  );
  const uploadBtn = (
    <button className="primary" onClick={() => picker.current.click()}>
      <Plus />
      Upload video
    </button>
  );
  function table(rows) {
    return rows.map((x) => (
      <article className="row item" key={x.id}>
        <Film />
        <div className="grow">
          <strong>{x.title}</strong>
          <p>
            {bytes(x.size)} ·{" "}
            {x.status === "Uploading"
              ? x.parts + " parts saved"
              : x.error ||
                (x.worker?.startsWith("edge-")
                  ? "Remote FFmpeg"
                  : x.worker?.startsWith("local-")
                    ? "Local FFmpeg"
                    : x.worker
                      ? "Packaged sample"
                      : "Waiting")}{" "}
          </p>
          {x.status === "Encoding" && <progress value={x.progress} max="100" />}
        </div>
        <small>
          {x.status} {x.status === "Encoding" && x.progress + "%"}
        </small>
        {x.status === "Failed" && (
          <button onClick={() => api("retry/" + x.id, {}).then(refresh)}>
            Retry
          </button>
        )}
        {x.status === "Ready" && (
          <button onClick={() => open(x.id)}>Watch</button>
        )}
        <button aria-label="Delete" onClick={() => remove(x)}>
          <Trash2 />
        </button>
      </article>
    ));
  }
  return (
    <div className="shell">
      <aside>
        {logo}
        <div className="workspace">
          <i>{d.email[0].toUpperCase()}</i>
          <div>
            <strong>My workspace</strong>
            <small>Personal</small>
          </div>
        </div>
        {nav.map(([name, Icon], i) => (
          <React.Fragment key={name}>
            {[0, 3].includes(i) && (
              <div className="tag">{i ? "MONITOR" : "WORKSPACE"}</div>
            )}
            <button
              title={name}
              aria-label={name}
              className={page === name ? "selected" : ""}
              onClick={() => navTo(name)}
            >
              <Icon />
              <span>{name}</span>
              {name === "Library" && <small>{videos.length}</small>}
            </button>
          </React.Fragment>
        ))}
        <footer>
          <small>{d.email}</small>
          <button
            title="Sign out"
            onClick={async () => {
              Object.values(jobs).forEach((j) => j.c.abort());
              await api("logout", {});
              J({});
              navTo("Library");
              set(null);
            }}
          >
            <LogOut />
            <span>Sign out</span>
          </button>
        </footer>
      </aside>
      <main>
        <header>
          <div className="row">
            <Layers />
            Workspace <ChevronRight />
            {page}
          </div>
          <div className="row">
            <LockKeyhole /> Private <i>{d.email[0].toUpperCase()}</i>
          </div>
        </header>
        <section>
          <input
            hidden
            multiple
            type="file"
            accept="video/*"
            ref={picker}
            onChange={(e) => {
              files(e.target.files);
              e.target.value = "";
            }}
          />
          {error && (
            <button className="error" onClick={() => E("")}>
              {error}
              <X />
            </button>
          )}
          <div className="row heading">
            {v && (
              <button onClick={() => navTo("Library")}>
                <ArrowLeft />
              </button>
            )}
            <h1 style={v ? { flex: 1 } : {}}>
              {page === "Library"
                ? "Video library"
                : page === "Player"
                  ? "Now playing"
                  : page}
            </h1>
            {!v && (
              <div className="row">
                <a href="/local" target="_blank" rel="noopener">
                  On this device
                </a>
                {uploadBtn}
              </div>
            )}
          </div>
          {page === "Library" && (
            <>
              <div className="hero">
                <div className="waves">
                  {Array.from({ length: 72 }, (_, i) => (
                    <b
                      key={i}
                      style={{
                        transform:
                          "rotate(" +
                          (i * 1.1 - 45) +
                          "deg) translateY(" +
                          i +
                          "px)",
                      }}
                    />
                  ))}
                </div>
                <div className="tag">
                  <Sparkles /> VIDEO SEARCH
                </div>
                <h2>Find a moment in your videos</h2>
                <form
                  className="query row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    go("Search");
                  }}
                >
                  <Search />
                  <input
                    placeholder="Where are closures explained?"
                    value={q}
                    onChange={(e) => Q(e.target.value)}
                  />
                  <button aria-label="Search transcripts">
                    <ArrowRight />
                  </button>
                </form>
              </div>
              <div className="row heading">
                <h3>
                  All videos <small>{videos.length}</small>
                </h3>
                <input
                  className="filter"
                  placeholder="Filter by title"
                  value={filter}
                  onChange={(e) => F(e.target.value)}
                />
              </div>
              {!videos.length ? (
                <div className="empty">
                  <FolderOpen />
                  <h3>Start your library</h3>
                  <p>Upload a video or try three short narrated lessons.</p>
                  {samples}
                </div>
              ) : (
                <>
                  <div className="grid">
                    {ready
                      .filter((x) =>
                        x.title.toLowerCase().includes(filter.toLowerCase()),
                      )
                      .map((x) => (
                        <article className="card" key={x.id}>
                          <button
                            className="poster"
                            onClick={() =>
                              open(
                                x.id,
                                x.position < x.duration - 1 ? x.position : 0,
                              )
                            }
                          >
                            <img src={"/poster/" + x.id} />
                            <em>{time(x.duration)}</em>
                            <i>
                              <Play fill="white" />
                            </i>
                            <b
                              style={{
                                width:
                                  ((x.position || 0) * 100) / x.duration + "%",
                              }}
                            />
                          </button>
                          <div className="row">
                            <div className="grow">
                              <strong>{x.title}</strong>
                              <p>
                                {JSON.parse(x.levels).at(-1)}p · {x.views} plays{" "}
                                {x.fingerprint && (
                                  <>
                                    {" "}
                                    /{" "}
                                    {x.ai.startsWith("Queued:")
                                      ? "Transcript queued"
                                      : x.ai}
                                  </>
                                )}
                                · {bytes(x.size)}
                              </p>
                            </div>
                            <button
                              aria-label="Delete"
                              onClick={() => remove(x)}
                            >
                              <Trash2 />
                            </button>
                          </div>
                        </article>
                      ))}
                  </div>
                  {table(videos.filter((x) => x.status !== "Ready"))}
                </>
              )}
            </>
          )}
          {page === "Search" && <Finder initial={q} open={open} />}
          {page === "Uploads" && (
            <>
              <div
                className={"empty " + (drag ? "selected" : "")}
                onDragOver={(e) => {
                  e.preventDefault();
                  G(true);
                }}
                onDragLeave={() => G(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  G(false);
                  files(e.dataTransfer.files);
                }}
              >
                <UploadCloud />
                <h3>Drop videos here</h3>
                <p>
                  {hosted
                    ? "Short clips go to this server. Files over 64 MiB, 5 minutes or 1080p open in device mode. Use test videos only for hosted processing. Files expire within six hours or on restart."
                    : "8 MiB parts / Up to 64 GiB per file."}{" "}
                  After a refresh, reselect the same file to resume.
                </p>
                {samples}
              </div>
              {d.speechEnabled && (
                <article>
                  <strong>Automatic transcripts</strong>
                  <p>
                    Audio is transcribed after encoding. Open the video to read,
                    search or download TXT, SRT and VTT. If language detection
                    is off, select a language in Transcript and retry.
                  </p>
                  <button
                    onClick={async () => {
                      const r = await fetch("/voice-check");
                      if (!r.ok) throw Error("Test clip unavailable");
                      files([
                        new File([await r.blob()], "Speech test.mp4", {
                          type: "video/mp4",
                        }),
                      ]);
                    }}
                  >
                    Upload a speech test without subtitles
                  </button>
                </article>
              )}
              {d.cloud && (
                <>
                  <Cloud
                    pass={cloudKey}
                    unlock={unlock}
                    refresh={refresh}
                    version={version}
                  />
                  <p role="status">{sync}</p>
                </>
              )}
              {d.remote && (
                <button
                  onClick={async () => {
                    const r = await fetch("/demo-clip");
                    if (!r.ok) throw Error("Sample clip unavailable");
                    const blob = await r.blob();
                    files(
                      ["A", "B"].map(
                        (label) =>
                          new File([blob], "Encoder test " + label + ".mp4", {
                            type: "video/mp4",
                          }),
                      ),
                    );
                  }}
                >
                  Upload two 4-second test clips
                </button>
              )}
              <Backup refresh={refresh} />
              {Object.values(jobs).map((j) => (
                <article key={j.file.name} className="row">
                  <strong>{j.file.name}</strong>
                  {j.text}
                  <button
                    onClick={() => (j.active ? j.c.abort() : add(j.file))}
                  >
                    {j.active ? "Pause" : "Resume"}
                  </button>
                </article>
              ))}
              {table(videos.filter((x) => x.status === "Uploading"))}
            </>
          )}
          {v && (
            <Watch
              key={v.id}
              v={v}
              at={selected.at || 0}
              user={d.email}
              speechEnabled={d.speechEnabled}
              refresh={refresh}
            />
          )}
          {page === "Workers" && (
            <>
              <p>
                {d.workers} local FFmpeg{" "}
                {d.remote ? " + 1 remote FFmpeg (shared with AI)" : ""} ·{" "}
                {videos.filter((x) => x.status === "Encoding").length} encoding
                · {ready.length} ready
              </p>
              {table(videos)}
            </>
          )}
          {page === "Analytics" && (
            <>
              <div className="grid">
                {[
                  ["Plays", sum("views")],
                  ["Watch time", time(sum("watched"))],
                  ["Source storage", bytes(sum("size"))],
                ].map(([k, n]) => (
                  <article key={k}>
                    {k}
                    <h2>{n}</h2>
                  </article>
                ))}
              </div>
              {ready.map((x) => (
                <article key={x.id}>
                  <strong>{x.title}</strong>
                  <p>
                    {x.views} plays · {time(x.watched)} watched ·{" "}
                    {x.latency
                      ? Math.round(x.latency) + " ms to playing"
                      : "No startup data"}{" "}
                    · {x.stalls || 0} stalls
                  </p>
                  <progress
                    max={Math.max(sum("watched"), 1)}
                    value={x.watched || 0}
                  />
                </article>
              ))}
            </>
          )}
          {page === "Security" && (
            <>
              <p>
                Signed playback · 5-minute tickets · 2 simultaneous sessions
              </p>
              <h3>Signed-in devices</h3>
              {d.sessions.map((s) => (
                <article key={s.key} className="row">
                  <div className="grow">
                    <strong>
                      {s.current ? "This device" : "Other session"}
                    </strong>
                    <p>{s.device}</p>
                  </div>
                  {!s.current && (
                    <button
                      onClick={() =>
                        api("revoke", { key: s.key }).then(refresh)
                      }
                    >
                      Revoke
                    </button>
                  )}
                </article>
              ))}
              <h3>Access events</h3>
              {!d.events.length && <p>No playback limits triggered.</p>}
              {d.events.map((x) => (
                <article key={x.created}>
                  {new Date(x.created).toLocaleString()} · {x.detail}
                </article>
              ))}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  location.pathname === "/local" ? <Device /> : <App />,
);
