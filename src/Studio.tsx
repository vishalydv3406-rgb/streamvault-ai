import React, { useState, useEffect, useRef } from "react";
import {
  Play,
  NotebookPen,
  Trash2,
  Download,
  Pencil,
  ArrowUpRight,
  AudioLines,
  FileVideo,
  ShieldCheck,
  LoaderCircle,
} from "lucide-react";

export function Signal() {
  return (
    <svg
      className="signal"
      viewBox="0 0 1200 350"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ink">
          <stop stopColor="#66f6ef" />
          <stop offset=".24" stopColor="#7871ff" />
          <stop offset=".49" stopColor="#6537bb" stopOpacity=".05" />
          <stop offset=".71" stopColor="#ad69ff" />
          <stop offset="1" stopColor="#ff9971" />
        </linearGradient>
      </defs>
      {Array.from({ length: 56 }, (_, i) => (
        <path
          key={i}
          d={`M-40 ${90 + i * 4} C 100 ${-170 + i * 10} 155 ${510 - i * 9} 320 ${200 + i} S 670 260 805 ${208 + i} S 1010 ${-135 + i * 11} 1260 ${230 - i * 3}`}
          fill="none"
          stroke="url(#ink)"
          strokeWidth=".95"
          opacity={0.35 + i / 110}
        />
      ))}
    </svg>
  );
}
const samples = [
  ["Scope & closures", "JavaScript"],
  ["Inside TCP", "Networking"],
  ["Deadlock prevention", "Operating systems"],
];
export function Welcome({ choose, open }) {
  const [drag, D] = useState(false),
    [loading, L] = useState(-1),
    [error, E] = useState("");
  async function demo(i) {
    L(i);
    E("");
    try {
      const [video, caption] = await Promise.all(
        ["mp4", "vtt"].map((ext) => fetch("/studio-sample/" + i + "." + ext)),
      );
      if (!video.ok || !caption.ok) throw Error();
      const seconds = (t) =>
        t.split(":").reduce((v, n) => 60 * v + Number(n), 0);
      const rows = (await caption.text())
        .trim()
        .split(/\r?\n\r?\n/)
        .slice(1)
        .map((block) => {
          const [times, ...lines] = block.split(/\r?\n/);
          const [start, end] = times.split(" --> ").map(seconds);
          return { start, end, text: lines.join(" ") };
        });
      open(
        new File([await video.blob()], samples[i][0] + ".mp4", {
          type: "video/mp4",
        }),
        rows,
      );
    } catch {
      E("Could not open the lesson. Try again or choose your own file.");
    } finally {
      L(-1);
    }
  }
  return (
    <>
      <div className="intro">
        <h1>Transcription studio</h1>
        <p>
          Turn a recording into searchable text, subtitles and timestamped
          notes.
        </p>
      </div>
      <section
        className={"dropzone " + (drag ? "over" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          D(true);
        }}
        onDragLeave={() => D(false)}
        onDrop={(e) => {
          e.preventDefault();
          D(false);
          if (loading < 0 && e.dataTransfer.files[0])
            open(e.dataTransfer.files[0], null);
        }}
      >
        <Signal />
        <div className="dropbody">
          <div className="disc">
            <AudioLines />
          </div>
          <h2>{drag ? "Release to open" : "Drop your video or audio here"}</h2>
          <p>MP4, WebM, WAV and other browser-supported formats</p>
          <button className="primary" onClick={choose} disabled={loading >= 0}>
            <FileVideo />
            Choose a file
          </button>
          <small>
            <ShieldCheck />
            Processed on this device · No upload limit
          </small>
        </div>
      </section>
      <div className="sampleTitle">
        <h3>Try a sample lesson</h3>
        <small>36 seconds each · Captions included</small>
      </div>
      <div className="lessons">
        {samples.map(([name, subject], i) => (
          <button key={name} disabled={loading >= 0} onClick={() => demo(i)}>
            <i>
              {loading === i ? (
                <LoaderCircle className="spin" />
              ) : (
                <Play fill="currentColor" />
              )}
            </i>
            <div>
              <small>{subject}</small>
              <strong>{name}</strong>
            </div>
            <ArrowUpRight />
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="explain">
        First transcription downloads Whisper. For best results use desktop
        Chrome or Edge and keep this tab open.
      </p>
    </>
  );
}

export function Notebook({ fileKey, player, go, clock, cache, name }) {
  const [notes, N] = useState([]),
    [draft, D] = useState(""),
    [anchor, pin] = useState(null),
    [edit, A] = useState(null),
    [ready, R] = useState(false),
    [error, E] = useState(""),
    box = useRef(null);
  const key = "notes:" + fileKey;
  useEffect(() => {
    let active = true;
    cache(key)
      .then((items) => {
        if (active) {
          N(items || []);
          R(true);
        }
      })
      .catch(() => E("Browser storage unavailable."));
    return () => {
      active = false;
    };
  }, [key]);
  async function save(items) {
    R(false);
    E("");
    try {
      await cache(key, "put", items);
      N(items);
      D("");
      A(null);
    } catch {
      E("Could not save notes. Check available browser storage.");
    } finally {
      R(true);
    }
  }
  function exportNotes() {
    const a = document.createElement("a");
    a.download = name + ".notes.txt";
    a.href = URL.createObjectURL(
      new Blob([notes.map((n) => clock(n.time) + "  " + n.text).join("\n\n")], {
        type: "text/plain;charset=utf-8",
      }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  return (
    <div className="book">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready || !draft.trim()) return;
          const item = {
            id: edit?.id || crypto.randomUUID(),
            time: edit?.time ?? anchor ?? player.current.currentTime,
            text: draft.trim(),
          };
          save(
            [...notes.filter((x) => x.id !== item.id), item].sort(
              (a, b) => a.time - b.time,
            ),
          );
        }}
      >
        {draft && <em>{clock(edit?.time ?? anchor ?? 0)}</em>}
        <textarea
          ref={box}
          aria-label="Note"
          placeholder="Write a note at the current time…"
          value={draft}
          onChange={(e) => {
            if (!draft) pin(player.current.currentTime);
            D(e.target.value);
          }}
          maxLength={4000}
        />
        <div className="row">
          <button className="primary" disabled={!ready || !draft.trim()}>
            <NotebookPen />
            {edit ? "Save changes" : "Save note"}
          </button>
          {edit && (
            <button
              type="button"
              onClick={() => {
                D("");
                A(null);
              }}
            >
              Cancel
            </button>
          )}
          <button type="button" disabled={!notes.length} onClick={exportNotes}>
            <Download />
            Notes TXT
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      <p>Saved in this browser. Reopen the same file to see your notes.</p>
      {notes.map((n) => (
        <div className="noteLine" key={n.id}>
          <button disabled={!ready} onClick={() => go(n.time)}>
            <em>{clock(n.time)}</em>
            {n.text}
          </button>
          <button
            aria-label="Edit note"
            disabled={!ready}
            onClick={() => {
              D(n.text);
              A(n);
              box.current.focus();
            }}
          >
            <Pencil />
          </button>
          <button
            aria-label="Delete note"
            disabled={!ready || Boolean(edit)}
            onClick={() => {
              if (confirm("Delete this note?"))
                save(notes.filter((x) => x.id !== n.id));
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </div>
  );
}
