# Data contract • schemas 1 and 2

> For schema 3, read [the application reference](APPLICATION-FORMAT.md). This document covers the historical lab.

## Collection boundary

The example is a local, single-process client and server on two threads. The server only receives on a private channel. It calculates a small integer transform, records its own timestamps and sends them back with the request ID. Only the client writes the recorder. One synchronous request can be outstanding. IDs start at zero, unique within the capture. Across files use the file plus ID as identity. The client checks both ID and result. This is real QNX synchronous IPC within one address space.

The instrumentation API in target/capture.h offers a monotonic read, a bounded mark operation with duplicate protection and an application-specific JSON export. Capacity is 24 rows of eight timestamps with presence bits. The lab emits nothing until the worker has joined and coverage checks pass. No locks, allocation, log writes or file transfers are introduced by the recorder in the measurement loop. Timing reads and timeout setup still cost time. Overhead has not been characterized. The writer is specific to the demo contract and must change alongside another workload.

The first release is a future monotonic instant. Each next release is R0 + ID × P. Waits are absolute and interrupted sleeps retain their target. A late task catches up on its original grid, without skipping IDs. This supersedes the preliminary skip proposal. Overlap with a prior transaction can contribute to start delay. ID 0 is included, with no warmup exclusion. The process reads initial scheduler policy and priority and leaves them unchanged. It does not observe effective per-message priorities. A relative two-second TimerTimeout bounds intended IPC blocking, separate from the application deadline. This is not a watchdog for the entire VM.

## File shape

Schema 1 uses UTF-8 JSON, maximum 5 MiB. Schema 2 variations are described below. One object with the following fields, no optional extensions. The synthetic generator in host/engine.js is an executable example. Export a synthetic pair in Data sources for sample files.

| Keys | Type and semantics |
|---|---|
| schema, origin, unit, clock | Number 1, qnx or synthetic, ns, CLOCK_MONOTONIC. Origin is declared, not authenticated. |
| task, environment, revision | Short ASCII identifiers using letters, digits, dots, underscores and hyphens. The environment string is a lab label, not a fingerprint. |
| scenario, pair | A–E baseline or F correction. Pair always identifies the baseline letter. |
| count, written, dropped | Nonnegative integer counts of planned requests, written events and lost events. 1–10,000 planned. |
| policy, priority | Nonnegative integer scheduler metadata. Synthetic values are illustrative. |
| start, period, resolution | Unsigned decimal strings in nanoseconds. Start is first scheduled release. Duration fields must be positive and at most one hour. |
| budget | Six positive nanosecond strings in the order below. Their sum D must be at most P. |
| events | Triples [numeric request ID, event name, unsigned decimal timestamp string]. No cross-machine clock subtraction. |

Each row needs release, start, send, receive, processed, reply, return and deadline. The final timestamp is contractual, not an eighth observation in chronological order. Deadline equals release + D. The other seven instants must be nondecreasing. Events may arrive out of order. Duplicate or missing boundaries, reversals, invalid release grids and unsupported long responses exclude that request. Accounting loss prevents comparison. Bad types, malformed JSON, unknown ID or event and unsafe timestamps reject the file. Duplicate JSON object keys are rejected. Use trusted local captures only. The app does not detect forged or semantically deceptive metadata.

## Evidence and calculations

| Interval | Boundaries | What it can include |
|---|---|---|
| Start delay | release → start | Timer resolution, intended waiting, carryover, VM pauses |
| Client work | start → send | Application preparation or an injected wait |
| Send to receipt | send → receive | Timeout setup, sending, waiting and receiver wakeup |
| Service work | receive → processed | Handler elapsed time including any preemption |
| Reply hold | processed → reply | Time until the service is about to call MsgReply |
| Return path | reply → return | Reply call and client resumption |

The analyzer uses BigInt for absolute time, then safely bounded relative integer nanoseconds. Response equals return minus release. Miss means response strictly exceeds D. Overrun is max(0, response − D). IPC round trip is return minus send. Work is client plus service work, not CPU time. Jitter is the difference between consecutive start delays, unavailable across gaps. Rates divide by valid records and show coverage. Minimum, median (midpoint for even samples), maximum and nearest-rank p95 use valid samples. Suppress p95 below 20. Millisecond labels round for readability. Raw records and reports retain nanoseconds.

The sum of six signed deviations from budget equals response minus deadline. Show every tied largest positive deviation. Confidence applies to measured arithmetic only. Scheduling causes remain unknown. Suggestions identify the next observation to make. The what-if view replaces exactly one interval with its budget or paired observation, leaving the other five constant. That is an arithmetic sensitivity check, not evidence of a fix.

Compare complete A–E and F files by ID only after matching origin, contract, task, revision, environment, pair, counts, scheduling metadata, resolution and clock. Differences are after minus before. Recovery and new misses are counted independently. Identical labels cannot establish identical VM load. F removes deliberate waits. It does not establish a production optimization.

## Host design

The lab parser is part of the generated offline studio.html. Choose Full studio and Laboratory. Browser network connections are blocked by its content security policy. The separate .NET executable is the Windows investigation shell. Only the development QA helper embeds and extracts the browser page.
## Revision ipc3 • additional schema 2 observations

A–E and their matched F remain schema 1. The ipc3 producer records its first planned release before starting the worker, with the same 20 ms nominal lead. It also carries one additional receiver field in the reply. This changes the measurement context. Pair only within a revision. Historical ipc1 and ipc2 captures are still readable. Only a single synchronous stream is accepted.

- Q and F-Q use schema 2 with a ninth event named listen for every ID. It is recorded by the worker immediately before arming its receive guard. It can precede release. It cannot follow receipt or precede the prior accepted service reply intent. The recorder appends these events after the other rows. Use the same monotonic domain throughout. The split is beforeListen = max(0, listen − send), afterListen = receive − send − beforeListen. Both are contained within the original request path. A receiver mark before submission does not prove an actual blocked state.
- T uses schema 2 with one ID. Keys outcome = ETIMEDOUT and timeoutLimit (an unsigned nanosecond string) accompany release, start, send, timeout and deadline. The timeout event is observed after an error return. It is not the end of completed work. Valid T records have all five marks, no loss, no success metrics and no F counterpart. Inconsistent or missing timeout evidence is rejected. It cannot be inferred from gaps.
- On both schemas, times are plain decimal strings. JSON number tokens must be plain unsigned integers. Duplicate JSON object fields including escaped aliases are now rejected before decoding. Event duplicates still exclude the affected ID. Missing observations are never filled. Only the contractual release, deadline and budget are derived.
