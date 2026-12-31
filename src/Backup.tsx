import React, { useState } from "react";
import { api, upload } from "./api";
const enc = new TextEncoder();
const max = 64 * 1024 ** 2;
async function key(pass, salt) {
  const raw = await crypto.subtle.importKey(
    "raw",
    enc.encode(pass),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export function Backup({ video = null, position = 0, refresh }) {
  const [pass, set] = useState(""),
    [file, F] = useState(null),
    [status, S] = useState(""),
    [busy, B] = useState(false);
  async function run() {
    B(true);
    try {
      if (video) {
        const handle = window.showSaveFilePicker
          ? await window.showSaveFilePicker({ suggestedName: "lesson.svault" })
          : null;
        S("Encrypting backup...");
        const response = await fetch("/source/" + video.id, {
          headers: { "x-vault": "1" },
        });
        if (
          !response.ok ||
          Number(response.headers.get("Content-Length")) > max
        )
          throw Error("Source unavailable or larger than 64 MiB");
        const { cues, notes } = await api("details/" + video.id);
        const header = JSON.stringify({
          notes: notes.map(({ start, text }) => ({ start, text })),
          cues,
          position,
          title: video.title,
        });
        if (enc.encode(header).length > 500000)
          throw Error("Notes and captions exceed 500 KB");
        const archive = await seal(await response.blob(), pass, header);
        if (handle) {
          const writer = await handle.createWritable();
          await writer.write(archive);
          await writer.close();
        } else {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(archive);
          a.download = "lesson.svault";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        }
        S("Encrypted backup exported.");
      } else {
        const { source, meta } = await unseal(file, pass);
        S("Restoring upload...");
        await upload(source, new AbortController().signal, S, meta);
        S("Restored to the encoding queue. Your saved position is in Notes.");
        refresh();
      }
      set("");
    } catch (e) {
      S(
        e.name === "OperationError"
          ? "Incorrect passphrase or damaged file."
          : e.message,
      );
    } finally {
      B(false);
    }
  }
  return (
    <details>
      <summary>
        {video ? "Encrypted backup" : "Restore encrypted backup"}
      </summary>
      <p>
        {video
          ? "Save the video, captions and notes to a local or cloud-synced folder. You need this passphrase to restore."
          : "Decrypt locally and re-upload to this workspace. Keep this tab open."}
      </p>
      {!video && (
        <input
          type="file"
          accept=".svault"
          onChange={(e) => F(e.target.files[0])}
        />
      )}
      <input
        type="password"
        autoComplete="new-password"
        placeholder="Passphrase (12+ characters)"
        value={pass}
        onChange={(e) => set(e.target.value)}
      />
      <button
        disabled={busy || pass.length < 12 || (!video && !file)}
        onClick={run}
      >
        {video ? "Save backup" : "Restore video"}
      </button>
      <p role="status">{status}</p>
    </details>
  );
}

export async function seal(file, pass, header) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = await new Blob([header, "\n", file]).arrayBuffer();
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(pass, salt),
    plain,
  );
  return new Blob(["SV01", salt, iv, data]);
}
export async function unseal(file, pass) {
  if (
    !file ||
    file.size > max + 501000 ||
    (await file.slice(0, 4).text()) !== "SV01"
  )
    throw Error("Choose a valid StreamVault backup.");
  const buffer = new Uint8Array(await file.arrayBuffer());
  const data = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: buffer.slice(20, 32) },
      await key(pass, buffer.slice(4, 20)),
      buffer.slice(32),
    ),
  );
  const n = data.indexOf(10);
  if (n < 1 || n > 500000) throw Error("Invalid archive");
  const meta = JSON.parse(new TextDecoder().decode(data.subarray(0, n)));
  const source = new File(
    [data.subarray(n + 1)],
    String(meta.title) + ".video",
  );
  return { source, meta };
}
