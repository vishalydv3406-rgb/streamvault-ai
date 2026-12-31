# StreamVault AI

[**Open the hosted demo**](https://streamvault-ai.onrender.com/) &mdash; Choose Explore sample lessons and search for closures. The result at 00:12 opens the explanation. Samples are generated from source. The hosted profile includes keyword search, excerpt-based study cards and opt-in AI answers. Open Ask, enable SmolLM2 and ask what a closure is. Install Ollama locally for Qwen.

[Benchmarks](BENCHMARKS.md) | [Security and limits](SECURITY.md)

A local, single-host video workspace. Tested with Node 24.13, Chrome and Windows x64. Use trusted videos only. This version is for development and demonstrations.

## Long recordings on this device

Open [Transcribe a lecture](https://streamvault-ai.onrender.com/local) in desktop Chrome or Edge. Choose a local video or audio file, select its spoken language or auto-detection, then click **Transcribe**. No sign-in is required. The 64 MiB and five-minute hosted limits apply only to server uploads. This mode keeps the media on your computer and runs quantized multilingual Whisper Tiny in a browser worker. Processing speed and supported codecs depend on your device. Check machine-generated text against the recording.

The first run needs an internet connection for the model and runtime. Leave the tab open during inference. Watch alongside the transcript, search for a phrase, click a timestamp, or export TXT, SRT or WebVTT. The browser saves completed 24-second sections in IndexedDB. To resume after closing the tab, reopen the page in the same browser profile, choose the same file and language and click **Resume**. Clearing browser data removes progress. On shared computers use **Clear saved transcript** after export. Device transcripts do not sync with the cloud library or its Ask tool.

Docker builds the engine automatically. For a native install run `npm ci`, then `npm run device` from the repository root with curl installed, followed by `npm start`. Use localhost or HTTPS for browser storage and WebCodecs. The model comes from [Xenova/whisper-tiny](https://huggingface.co/Xenova/whisper-tiny).

Try **Scope & closures** for an interactive sample with included captions. In the studio, use Space to play or pause, the arrow keys to skip five seconds, and N for notes when focus is outside the controls. To review a passage, set the loop start, advance the playhead and set the loop end. The Notes tab captures the time when you start typing. Reopen the same file in the same browser to edit your notes or download them as text. Notes are stored separately from transcripts.

Run `npm run build` and `node tests/studio.mjs` with the example videos generated to test the studio UI.

## Start here

On this Windows machine, double-click **Start-StreamVault.cmd**. For local Qwen, close that server and use **Start-With-AI.cmd** instead. Keep the terminal open. Both launchers open http://127.0.0.1:4390 after setup. Press Ctrl+C to stop. Do not run both simultaneously.

From a fresh checkout, install Node 24, run `npm ci`, then `npm start`. An online npm registry or a populated cache is needed to install dependencies. On Windows run npm run demo with Chrome and Windows Speech installed to generate sample media before running tests. The Docker build generates its own samples from the checked-in captions. Use current system FFmpeg via the FFMPEG environment variable if available. The cached installer supplies an old build for offline development.

1. Create a local account using any email-shaped identifier and an eight-character or longer password. There is no email verification or password recovery.
2. Click **Load sample lessons**. The Workers page shows actual FFmpeg jobs. Return to Library once Scope & closures is ready.
3. Search **Where are closures explained?**. Choose the result at 00:12. Press play.
4. Save a moment, add a note and visit Analytics. The player displays the most recent position when reopened.
5. Try Upload video with a trusted MP4. Pause during transfer. After a page reload select the same file again. Previously uploaded chunks are checked against the file.
6. Hosted and Docker uploads are transcribed automatically using multilingual Whisper Tiny. Open Library, select a video, then choose Transcript. Wait for speech processing, click a timestamp or export TXT, SRT or VTT. If detection is wrong, choose the spoken language and select Transcribe again. Accuracy varies with noise, accents and mixed languages. For corrections, import a timed SRT or WebVTT subtitle file in the player. Loading a new file replaces previous captions. The sample lessons have original captions and Windows-synthesized speech.

## Optional AI

Run `npm run ai` for a local Ollama endpoint. The launcher uses a running localhost service or starts Ollama when installed. It does not download models. The default is qwen3:4b. Set CHAT_MODEL to change it. Without a model, search falls back to literal caption terms with simple suffix normalization and Ask shows matching excerpts. With Qwen, Ask returns a model answer plus selected source moments. Check claims against the transcript. Study generates a short guide with a recall question per 40 cues and exports Markdown.

Optional EMBED_MODEL enables Ollama /api/embed with an installed embedding model. Vectors are cached in memory. Without embeddings the model sees at most 45 keyword-ranked cues per query. This limits recall on long videos. The Chapters tab uses cue times, not topic inference. Model requests time out after 180 seconds. Keep OLLAMA_URL private. Text excerpts are sent to this configured server.

For native Node speech recognition set SPEECH_CLI and SPEECH_MODEL to absolute paths to whisper-cli and its multilingual GGML model. Alternatively install faster-whisper in a compatible Python environment, set PYTHON to that executable and WHISPER_MODEL to a local model directory or model name. Model names may require an initial download. Processing runs after media becomes ready. Set OCR=1 with tesseract installed for screen text at eight-second intervals. The sample transcript was supplied rather than transcribed.

## Architecture

React and TypeScript bundle through esbuild. A Node HTTP process handles accounts, sessions, uploads, media authorization, search and reporting. SQLite WAL stores metadata and the durable queue. Files are under DATA_DIR (default data). Each atomic claim gets a new output directory, a heartbeat, and FFmpeg subprocesses. Stale encoding leases expire after 60 seconds. WORKERS controls local concurrency. Do not share the database across machines. Source files are retained. Allow disk space for parts, assembly and outputs.

The client uses three upload lanes, 8 MiB parts and per-part SHA-256. The server reconciles saved parts by account, size and file fingerprint. The maximum accepted size is 64 GiB. Playback uses HLS with fragmented MP4, a small Media Source Extensions reader and native HLS where available. FFmpeg also emits a DASH manifest. The UI plays HLS. Manual quality changes affect upcoming unbuffered segments on MSE. Native playback may choose its own quality.

## Run checks

- npm test — browser journey, upload checks, permissions and playback. Requires Chrome on Windows or Playwright Chromium elsewhere.
- npm run benchmark — 8 GiB fixture. Reserve at least 20 GiB free space. Successful runs remove generated large media.
- node tests/scale.js — compare 1, 2 and 4 concurrent slots.
- node scripts/ai.js --test — Qwen retrieval smoke test with the local model.
- npm run demo — regenerate the three included media samples on Windows with Chrome and System.Speech.

Test databases and screenshots go into new test-vault-* folders. The AI smoke test uses trial-ai. Do not use these locations for user data.

## Deployment status

Dockerfile and compose.yaml are local alternatives, unverified on this host. Run docker compose up --build. To override the bundled model with faster-whisper set build variable WHISPER=1 and WHISPER_MODEL=small. To reach a local model from Docker Desktop configure OLLAMA_URL appropriately. The database and sources persist in the vault volume.

This is a personal workspace per account. It does not implement organizations, team roles, OAuth, MFA, billing, public sharing, commercial DRM, a replicated job database, private CDN delivery, Qdrant, full watch-interval metrics, advanced anomaly models, cloud infrastructure, production monitoring or high availability. The hosting profile activates with RENDER or DEMO_MODE=1. It uses HTTPS, limits uploads to 64 MiB and five minutes, encodes uploads up to 720p and removes videos after six hours. Ephemeral storage can reset at any time. No paid services were provisioned. See SECURITY.md before considering network exposure.


## Free deployment

- The main Render app owns sessions, uploads, SQLite and the FFmpeg queue. Hosted limits are unchanged. The two web services share free hours and may sleep. Keep originals outside Render.
- The Render static service caches only the three generated lessons. The MediaSource player shows **Lesson CDN** while using it and falls back to the origin. Refresh this static deployment manually after changing the samples. Version the CDN path in both the player configuration and build when changing encoded content.
- A separate Singapore service runs SmolLM2-135M-Instruct Q4 on CPU. Enabling the checkbox in Ask sends the question and up to three matching passages through the app to this worker. It processes one request at a time. A cold start, quota or timeout can return excerpts alone. Compare generated text with the timestamped evidence. Retrieval here is lexical. For local vector retrieval use Ollama.
- For uploads up to 64 MiB open the finished player and select **Encrypted backup**. Use a unique passphrase and save the .svault file in a synced folder. To recover after a reset create a new workspace, open Uploads and select **Restore encrypted backup**. The browser decrypts and uploads the original again for encoding with the saved captions, notes and resume bookmark. Account data, viewing history and renditions are excluded. Save again after changes. There is no passphrase reset.
- render.yaml provisions only the static and inference services. Custom forks must replace the three hardcoded service hostnames, including the verification endpoint and content security policy, before publishing. The main Dockerfile installs the Blob SDK from cloud/package.json. Set BLOB_READ_WRITE_TOKEN on the main service only, with a dedicated private store. No Vercel project deployment is required.

### Automatic original backups

Open Uploads, generate a random recovery key, save it in a password manager, and enable automatic backup. New uploads in this tab are encrypted in the browser and backed up independently of the workspace. Wait for confirmation before closing the tab. Enter the same key after a restart in any new workspace to list and restore originals. Accounts, captions, watch history, and later edits are separate. Use the portable backup for a snapshot of those video annotations. Workspace deletion does not remove private backups. Delete backups separately while the vault is unlocked. Limits are eight files per vault and 128 files or 512 MiB shared across the demo. A provider quota may also limit operations.

### Distributed transcoding

Uploads can use one remote slot on the second Render host and the local queue slots. Choose **Upload two 4-second test clips** on Uploads and inspect Workers for the host assigned to each job. The app sends signed job metadata and source bytes over HTTPS. The remote host validates the digest, generates HLS and DASH in a temporary folder and streams the assets back for validation. The remote slot shares capacity with AI. If unavailable, a failed first attempt is retried locally. Queue state still resides on a single host.

Run `node tests/remote.js` with Python cryptography installed after generating samples. The test starts an isolated Python encoder, checks rejection of an unsigned request and verifies both lanes.
