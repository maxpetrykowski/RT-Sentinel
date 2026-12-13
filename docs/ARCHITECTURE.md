# Investigation architecture

```text
Target application → bounded C recorder → immutable job → observer → TLS 1.3
                                                                     ↓
Local v3 file → explicit picker → file worker        live worker ← host-only listener
                                 ↓                           ↓
                              frame       OR               frame
                                      Windows shell
                                        ↓
                              held text in process memory

Browser companion ← manually selected synthetic file or built-in fixture
```

The Windows shell runs one analysis worker at a time. Switching modes prompts when evidence or identity exists. It closes the previous stdin and waits for shutdown before starting the next process asynchronously. A stale callback checks its disposed worker. Frames are bounded. The live worker owns the listener and ephemeral credentials. The file worker uses a separate entry point with Node permissions and receives bounded bytes over stdin. It has no protocol for creating an identity or arming a receiver. The browser has no bridge to either worker. This architecture assumes a trusted host and intact runtime. It is not a security boundary against local malicious software.

Keep selection stores only a formatted string for the current job, including matched baseline evidence when permitted. A confirmed timeout has a separate text record. One slot per source survives mode changes, with explicit replacement and forgetting. No raw document, certificate or reusable baseline crosses modes. Closing drops references. A deliberate choice to preserve a complete investigation would need additional governance over storage, destination, origin and access. The active baseline is still local to its worker.

See [current protocol](LIVE.md), [application data](APPLICATION-FORMAT.md) and [review boundaries](ASSURANCE.md).

## Code map

- target/rts3.c validates and records checked serial jobs. target/feed.c publishes job frames and seals a complete capture. The live and offline producers are separate. See [the native map](NATIVE.md).
- host/engine.js validates tokens, laboratory records and statistics. host/application.js checks the v3 profile, serial occupancy, coverage and comparison permit. tools/desk.js projects accepted results and constructs the text record. tools/sentinel.js runs the offline analysis and policy gate.
- host/Runtime.cs checks hashes, starts the correct Node worker and ends that process when the source changes. host/Live.cs owns the shell. host/Held.cs keeps explicitly retained text for one selection in each source. tools/local.js receives file bytes and tools/live.js owns the connection lifecycle. tools/receiver.js implements the bounded TLS endpoint. tools/frames.js reconciles the final document.
- The browser companion is assembled locally from host templates, CSS and JavaScript by tools/build.py. Its hash-bound inline script uses an isolated analysis worker. No external analytics or model. Use synthetic data only. The older lab has separate [schema rules](FORMAT.md) and [counterfactual constraints](MATH.md).
- The design assumes a trusted desktop. Review [assurance](ASSURANCE.md), verify source and runtime provenance and keep authentic records out of shared storage. No automatic target discovery, remote control channel or persistent recording.
