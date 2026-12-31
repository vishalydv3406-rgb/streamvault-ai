import React, { useState } from "react";
import { api } from "./api";
export default function Study({ id, seek, clock }) {
  const [guide, show] = useState(null),
    [busy, set] = useState(false);
  async function generate() {
    set(true);
    try {
      show(await api("study/" + id, {}));
    } finally {
      set(false);
    }
  }
  function download() {
    let text = guide
      .map(
        (x) =>
          "## " +
          clock(x.start) +
          " " +
          x.title +
          "\n\n" +
          x.summary +
          "\n\n" +
          x.question +
          "\n\n" +
          x.answer,
      )
      .join("\n\n");
    let a = document.createElement("a");
    a.download = "study-notes.md";
    a.href = URL.createObjectURL(new Blob([text]));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <>
      <p>
        Review timed excerpts and test your recall. Select a question to reveal
        the answer.
      </p>
      <button onClick={generate} disabled={busy}>
        {busy ? "Reading captions…" : "Generate study guide"}
      </button>
      {guide?.length === 0 && <p>No suitable captions for study cards.</p>}
      {guide?.length > 0 && <button onClick={download}>Export Markdown</button>}
      {guide?.map((x) => (
        <article key={x.start}>
          <button className="hit" onClick={() => seek(id, x.start)}>
            <em>{clock(x.start)}</em>
            {x.title}
          </button>
          {!x.extractive && <p>{x.summary}</p>}
          <details>
            <summary>{x.question}</summary>
            {x.answer}
            {x.extractive && <p>{x.summary}</p>}
          </details>
        </article>
      ))}
    </>
  );
}
