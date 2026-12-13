# Reproduce the QNX connection

The artifact is a Windows host tool and source for bounded QNX 8.0 x86_64 developer examples. This map gives the code to inspect and a procedure to follow in an authorized environment. It contains no guest output. Start with the [codelab](CODELAB.md). A reviewer needs their own entitled SDP, compatible target and transfer authority.

| Question | Original source and function | What to inspect |
|---|---|---|
| How is a release defined? | target/rts3.c rts3_validate, rts3_init, rts3_release | Caller storage, distinct serial keys, offset, period, unsigned range, common epoch and a complete budget. |
| What stamps are available? | target/rts3.c rts3_now, rts3_mark, rts3_mark_at, rts3_write | CLOCK_MONOTONIC, phase order, rejections, flush and controlled serialization. |
| What makes this a native service? | target/audio_index.c audio, client, analyze, server | Private ChannelCreate, per-client ConnectAttach, synchronous MsgSend, service MsgReceive and MsgReply, errors, reply identity and numeric correctness. |
| Where is the controlled change? | target/audio_index.c analyze and check_pair | Locate the single delayed window and the unchanged response requirement. The two clients have different periods and can overlap. |
| Can the observer avoid partial rows? | target/send.c job, watch, main and target/feed.c rts_feed_row, rts_feed_end | Release publication of complete rows, acquire before reading, observer drain before final document. Real-time work may still be perturbed. |
| What is a timeout? | target/send.c timeout_demo and target/timeout.c probe_timeout | TimerTimeout plus a subsequent guarded send. A missing response is kept distinct from a completed job. |
| What reaches Windows? | target/pair.sh, tools/receiver.js, tools/frames.js Feed, tools/desk.js Desk | One authorized peer, strict trust checks, per-row arithmetic, hash agreement, terminal state and replay guard. |
| What is automated? | host/application.js parse and compare, tools/sentinel.js applicationCommand | Per-job decisions, compatibility, directed consent and a gate on all streams. |

The Windows shell has separate file and listener workers. The browser companion has no connection to either. The legacy `rtlab` programs are separate finite teaching controls. The principal two-client example writes a closed file. The live exercise streams a distinct single-writer pipeline plus a separate timeout control.

Build with `tools/application.cmd` and `tools/check-contract.cmd`. These reference the installed qcc and `-Vgcc_ntox86_64`. They do not distribute the SDK. Check binary integrity, use a fresh guest directory, run the fixed serializer control, then compare v1 and v2 under equivalent conditions. Review completeness and functional correctness before computing a change. Test live separately with the [connection guide](LIVE.md). No captured guest values are required to run the [synthetic investigation](PRACTICUM.md). Re-evaluate target support and permissions on each new configuration.
