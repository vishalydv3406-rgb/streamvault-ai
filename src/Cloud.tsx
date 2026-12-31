import React, { useState, useEffect } from "react";
import { seal, unseal } from "./Backup";
import { upload } from "./api";
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
async function request(pass, method = "GET", id = "", body?: Blob) {
  const capability = hex(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode("StreamVault access " + pass),
      ),
    ),
  );
  const r = await fetch("/vault" + (id ? "/" + id : ""), {
    method,
    headers: { "x-archive": capability, "x-vault": "1" },
    body,
  });
  if (!r.ok) throw Error((await r.json()).error);
  return id && method === "GET" ? r.blob() : r.json();
}
export async function archive(file, pass) {
  if (file.size > 64 * 1024 ** 2) throw Error("Cloud limit is 64 MiB");
  const blob = await seal(
    file,
    pass,
    JSON.stringify({
      title: file.name.replace(/\.[^.]+$/, ""),
      position: 0,
      cues: [],
      notes: [],
    }),
  );
  return request(pass, "PUT", "", blob);
}
export function Cloud({ pass, unlock, refresh, version }) {
  const [input, set] = useState(""),
    [items, list] = useState([]),
    [status, S] = useState(""),
    [busy, B] = useState(false);
  async function action(fn) {
    B(true);
    S("");
    try {
      await fn();
    } catch (e) {
      S(e.message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    let active = true;
    if (pass)
      request(pass)
        .then((rows) => {
          if (active) list(rows);
        })
        .catch((e) => {
          if (active) S(e.message);
        });
    return () => {
      active = false;
    };
  }, [pass, version]);
  return (
    <article>
      <h3>Private cloud backups</h3>
      {pass ? (
        <>
          <p>
            Automatic backup is on for new uploads in this tab. Originals only.
            Local edits and deletions do not change backups.
          </p>
          <button
            disabled={busy}
            onClick={() => {
              unlock("");
              list([]);
              set("");
              S("");
            }}
          >
            Lock vault
          </button>
          <button
            disabled={busy}
            onClick={() => action(async () => list(await request(pass)))}
          >
            Refresh backups
          </button>
          {items.map((x) => (
            <div className="row" key={x.id}>
              <p>
                {new Date(x.created).toLocaleString()} ·{" "}
                {(x.size / 1048576).toFixed(2)} MiB
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    const { source, meta } = await unseal(
                      await request(pass, "GET", x.id),
                      pass,
                    );
                    await upload(source, new AbortController().signal, S, meta);
                    S("Restored to the encoding queue.");
                    refresh();
                  })
                }
              >
                Restore
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm("Permanently delete this cloud backup?"))
                    action(async () => {
                      await request(pass, "DELETE", x.id);
                      list(await request(pass));
                    });
                }}
              >
                Delete backup
              </button>
            </div>
          ))}
        </>
      ) : (
        <>
          <p>
            Generate a key or enter your existing one. Save it privately before
            enabling backups. Anyone with it can access this vault. Lost keys
            cannot be recovered. After a server reset, open a new workspace and
            use the same key.
          </p>
          <button
            onClick={() => set(hex(crypto.getRandomValues(new Uint8Array(32))))}
          >
            Generate recovery key
          </button>
          <input
            aria-label="Cloud recovery key"
            autoComplete="off"
            style={{ width: "100%" }}
            value={input}
            onChange={(e) => set(e.target.value.trim())}
          />
          <button
            disabled={busy || !/^[a-f0-9]{64}$/.test(input)}
            onClick={() => {
              unlock(input);
              set("");
            }}
          >
            Enable automatic backup
          </button>
        </>
      )}
      <p role="status">{status}</p>
    </article>
  );
}
