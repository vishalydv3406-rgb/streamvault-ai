# Local measurements

These are single runs on the development laptop, not cloud throughput claims.

| Check | Observation |
|---|---|
| Large upload | 8 GiB (1,024 × 8 MiB) over loopback in approximately 31 seconds |
| Reconnection | New authenticated session after 128 parts, verified saved hashes and resumed without retransmitting those parts |
| Ready | 96.30 seconds including transfer, assembly and encoding |
| Output | 360p, 480p, 720p and 1080p HLS plus DASH manifest |
| Four four-second clips with one worker slot | 6.04 s |
| Same with two slots | 4.22 s |
| Same with four slots | 2.94 s |
| Local Qwen 3 4B | Paraphrase about a function remembering a variable after its parent returns selected the correct 00:12 cue |

The 8 GiB source is a short 1080p MP4 with an ISO BMFF free space box. This measures byte handling, not eight gigabytes of unique frames. The benchmark checks assembled length, per-part hashes and Ready state. It simulates interruption at a part boundary using a fresh login. It does not disable the network adapter. The initial run lost a polling connection, so the test retries status reads. The repeat run completed. Scaling numbers include four independent FFmpeg jobs on one host. No CDN startup, retrieval accuracy, Whisper accuracy, OCR, sustained concurrency or distributed worker measurements are claimed.

The Chrome integration suite separately verified a real file upload, four outputs, a jump to 12 seconds, playback, saved notes, watch time, rejection of incomplete and corrupt uploads, cross-account denial, signed access to both manifests and individual segments, third-session denial and revocation.

