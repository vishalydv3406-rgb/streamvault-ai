// HLS VOD reader for our aligned fMP4 output. Native HLS on Safari.
export function attach(
  video: HTMLVideoElement,
  base: string,
  start: number,
  quality: { current: number },
  report,
  fail,
  sample = false,
  cdn = "",
  delivery = (active: boolean) => {},
) {
  let stop = new AbortController(),
    signal = stop.signal;
  async function get(file: string) {
    if (sample && cdn && /^[\w.-]+$/.test(file)) {
      try {
        const response = await fetch(cdn + file, {
          credentials: "omit",
          redirect: "error",
          signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]),
        });
        if (response.ok) {
          if (cdn) delivery(true);
          return response;
        }
      } catch {
        if (signal.aborted) throw signal.reason;
      }
      cdn = "";
      delivery(false);
    }
    let r = await fetch(base + file, { signal });
    if (!r.ok)
      throw Error(
        r.status === 403
          ? "Playback authorization expired. Reopen this video."
          : "Playback request failed (" + r.status + ") for " + file,
      );
    return r;
  }
  const source = new MediaSource(),
    url = URL.createObjectURL(source);
  async function load() {
    const master = await (await get("master.m3u8")).text();
    let levels = [
      ...master.matchAll(
        /BANDWIDTH=(\d+).*?CODECS="([^",]+).*?\r?\n([^\r\n]+)/g,
      ),
    ];
    const audio = master.match(/TYPE=AUDIO.*?URI="([^"]+)"/)?.[1];
    let bw = 3000000;
    async function list(file) {
      let s = await (await get(file)).text(),
        t = 0;
      let init = s.match(/MAP:URI="([^"]+)"/)[1];
      let parts = [],
        duration = 0;
      for (const raw of s.split(/\r?\n/)) {
        const line = raw.trim();
        if (line.startsWith("#EXTINF:")) duration = parseFloat(line.slice(8));
        if (!line || line.startsWith("#")) continue;
        if (!(duration > 0)) throw Error("Missing segment duration");
        parts.push({ a: t, b: t + duration, file: line });
        t += duration;
        duration = 0;
      }
      return { init, parts, t };
    }
    const playlists = await Promise.all(levels.map((l) => list(l[3]))),
      sound = audio ? await list(audio) : null;
    source.duration = Math.max(playlists[0].t, sound?.t || 0);
    video.currentTime = start;
    async function pump(isAudio: boolean) {
      let buffer = source.addSourceBuffer(
        isAudio
          ? 'audio/mp4; codecs="mp4a.40.2"'
          : 'video/mp4; codecs="' + levels[0][2] + '"',
      );
      let last = -1;
      async function change(fn) {
        await new Promise<void>((resolve, reject) => {
          buffer.addEventListener("updateend", () => resolve(), { once: true });
          fn();
        });
      }
      while (!signal.aborted) {
        let t = video.currentTime,
          edge = t,
          r = buffer.buffered;
        for (let i = 0; i < r.length; i++)
          if (r.start(i) <= t + 0.08 && r.end(i) > t) edge = r.end(i);
        let index = 0;
        if (!isAudio) {
          levels.forEach((l, i) => {
            if (+l[1] < bw * 0.75) index = i;
          });
          if (quality.current >= 0) index = quality.current;
        }
        let playlist = isAudio ? sound : playlists[index];
        let part = playlist.parts.find((p) => p.b > edge + 0.08);
        if (!part || edge - t > 16) {
          if (
            !part &&
            edge - t < 0.2 &&
            t > source.duration - 0.25 &&
            !video.paused
          )
            video.pause();
          await new Promise((r) => setTimeout(r, 200));
          continue;
        }
        if (r.length && t - r.start(0) > 50)
          await change(() => buffer.remove(0, t - 25));
        if (last !== index) {
          let init = await (await get(playlist.init)).arrayBuffer();
          await change(() => buffer.appendBuffer(init));
          last = index;
          if (!isAudio) report(index);
        }
        let ts = performance.now(),
          data = await (await get(part.file)).arrayBuffer();
        if (!isAudio)
          bw =
            0.4 * bw +
            (0.6 * data.byteLength * 8000) /
              Math.max(1, performance.now() - ts);
        await change(() => buffer.appendBuffer(data));
        await new Promise((r) => setTimeout(r, 30));
      }
    }
    await Promise.all([pump(false), sound && pump(true)]);
  }
  let switched = false;
  function recover(reason) {
    if (signal.aborted) return;
    if (!sample || switched) {
      fail(reason);
      return;
    }
    switched = true;
    delivery(false);
    const position = video.currentTime || start,
      resume = !video.paused;
    stop.abort();
    video.src = base + "sample.mp4";
    video.currentTime = position;
    report(-1);
    if (resume) video.play().catch(() => {});
  }
  video.onerror = () => {
    if (switched) fail("Could not play this sample. Reopen the lesson.");
    else recover("This browser could not decode the stream.");
  };
  if (video.canPlayType("application/vnd.apple.mpegurl") && !window.chrome) {
    video.src = base + "master.m3u8";
    video.currentTime = start;
  } else {
    source.addEventListener(
      "sourceopen",
      () =>
        load().catch((e) => {
          recover(e.message);
        }),
      { once: true },
    );
    video.src = url;
  }
  return () => {
    stop.abort();
    video.onerror = null;
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  };
}
