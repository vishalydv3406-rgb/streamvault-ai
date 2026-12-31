"""One signed, size-limited encode per host. No client-specified FFmpeg options."""
import hashlib, json, os, re, subprocess, tempfile
from pathlib import Path

def package(folder, levels, audio):
    cmd=[os.getenv("FFMPEG","ffmpeg"), "-loglevel","error","-nostdin","-threads","1",
         "-filter_threads","1","-protocol_whitelist","file,pipe",
         "-format_whitelist","mov,matroska,webm,avi,mpeg,mpegts,flv,asf,ogg",
         "-i","source","-c:v","libx264","-preset","ultrafast","-pix_fmt","yuv420p",
         "-force_key_frames","expr:gte(t,n_forced*4)","-sc_threshold","0"]
    for i,h in enumerate(levels):
        cmd+=["-map","0:v:0",f"-filter:v:{i}",
              f"scale='if(gt(iw,ih),-2,{h})':'if(gt(iw,ih),{h},-2)'",
              f"-b:v:{i}",["800k","1400k","2800k"][i],f"-threads:v:{i}","1"]
    groups=[f"id={i},streams={i}" for i in range(len(levels))]
    if audio:
        cmd+=["-map","0:a:0","-c:a","aac","-b:a","128k","-ac","2","-ar","48000"]
        groups.append(f"id={len(levels)},streams=a")
    cmd+=["-t","300","-f","dash","-init_seg_name","init-stream$RepresentationID$.mp4",
          "-media_seg_name","chunk-stream$RepresentationID$-$Number%05d$.mp4",
          "-seg_duration","4","-use_timeline","1","-adaptation_sets"," ".join(groups),
          "-hls_playlist","1","manifest.mpd"]
    subprocess.run(cmd,cwd=folder,timeout=480,check=True,stderr=subprocess.DEVNULL)
    return {p.name:p.stat().st_size for p in folder.iterdir()
            if re.fullmatch(r"[\w-]+\.(mp4|m3u8|mpd|m4s)",p.name)}

def encode(handler,authorize):
    meta=handler.headers["X-Job"].encode("ascii")
    if len(meta)>512: raise ValueError()
    authorize(handler.headers,b"encode."+meta)
    job=json.loads(meta)
    size=int(handler.headers["Content-Length"])
    levels=job["levels"]
    if not 0<size<=67108864 or not 1<=len(levels)<=3 or not all(
        type(h) is int and 2<=h<=720 for h in levels): raise ValueError()
    handler.connection.settimeout(60)
    with tempfile.TemporaryDirectory() as d:
        folder=Path(d)
        digest=hashlib.sha256()
        with (folder/"source").open("wb") as f:
            while size:
                chunk=handler.rfile.read(min(size,262144))
                if not chunk: raise ValueError()
                digest.update(chunk)
                f.write(chunk)
                size-=len(chunk)
        if digest.hexdigest()!=job["sha"]: raise ValueError()
        files=package(folder,levels,job["audio"])
        total=sum(files.values())
        if not files or total>268435456: raise ValueError()
        header=json.dumps(files,separators=(",",":")).encode()+b"\n"
        handler.send_response(200)
        handler.send_header("Content-Type","application/octet-stream")
        handler.send_header("Content-Length",str(len(header)+total))
        handler.send_header("Cache-Control","no-store")
        handler.end_headers()
        handler.wfile.write(header)
        for name in files:
            with (folder/name).open("rb") as f:
                while chunk:=f.read(262144):
                    handler.wfile.write(chunk)

