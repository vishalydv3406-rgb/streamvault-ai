# Local trust boundary

Use local mode on loopback with trusted files. The hosted demonstration is for public test data only. Registration is open on the listening address. A local user with disk access can read the media. No at-rest encryption is configured.

Passwords use Node scrypt with a random per-account UUID salt. Sessions are random, stored hashed and expire after 24 hours. State changes require a custom request header and browser origins are checked. Cookies use HttpOnly and SameSite Strict. Secure cookies require an HTTPS PUBLIC_ORIGIN and TLS proxy.

Owner checks protect media and metadata. Each playback ticket is bound to a video and session with a process-local HMAC key. Tickets expire in five minutes and renew during playback. Restarting invalidates tickets. Reopen the video after long pauses. The two-session limit checks recent activity on authorization. It is not a hardware device lock. Client watermarking can be removed and may disappear in native fullscreen. It cannot block screen recording.

The SQLite queue and local media directory assume a single trusted host. FFmpeg runs with application permissions in the native launchers. The pinned offline FFmpeg binary is old. Before handling untrusted uploads use an updated decoder in a separate sandbox with no network, narrowly scoped filesystem access and strict resource limits. Add per-user quotas, abuse controls, backup and retention policies, isolated workers, audited authentication, TLS and a security review before production use.

The study and answer generators may make errors. Transcript contents are untrusted. Check citations. No model has tools or file access through the app.


Cloud originals use the same browser archive format, with a random recovery key. The server receives a separate derived bearer capability to list, read and delete encrypted backups. Anyone holding the recovery key can recover the files. Anyone holding the capability can delete them. Protect both and the store token. Sessions and original uploads remain temporary. The remote encoder receives plaintext for processing and shares a single concurrency slot with AI. The shared size cap assumes one coordinator.

Generated lessons are public assets. Only authenticated owners can export eligible original uploads through the source endpoint. Browser backups use a fresh 16-byte salt with PBKDF2-SHA256 (600,000 iterations) and AES-256-GCM with a random 12-byte IV. Encryption applies to the portable file. The main host processes plaintext. Protect the passphrase and verify recovery before discarding originals.

The separate inference worker checks Ed25519 signatures on timestamps and request bodies against the main service public key over HTTPS. Restarting the app rotates this key. The worker caches it for 90 seconds. Results are untrusted text. The public demo has shared resource limits and should only receive test content.
