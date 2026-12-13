# Instrument one operation in your own QNX 8 application

Private integration draft. See CODELAB.md in the full source for the learner walkthrough. Codex generated this material. Exercises require your own decisions. No publication authority. Use a disposable, noncritical workload in a licensed development environment. Keep actual measurements in approved private storage. Use synthetic examples in any shared workspace.

## 1. Establish the requirement

Pick one observable completion that matters to a caller, such as a thumbnail becoming available. Decide the scheduled release, deadline and whether a second job can start before the previous one finishes. If that is possible, give each independent serial client its own key. If no stable assignment exists, this format cannot safely represent the application. Decide how failures and timeouts will be surfaced separately. A partial run is never a passing policy result.

Choose **Build contract** in Files or **Contract builder** in studio.html. The pipeline preset has four jobs, a 150 ms period and a 100 ms deadline. The first interval allocates 20 ms from scheduled release to observed start. Rendering gets 50 ms and averaging gets 30 ms. All editor fields are decimal nanoseconds. Select **Validate and generate** and inspect the declarations. Try changing only the deadline to 90000000. The editor should reject the old allocations. Lower render to 40000000 or supply another justified split. Restore the original preset before following this example. The IPC preset uses a fixed sequence with editable allocations.

Use **Save capture_spec.h** only for reviewed, non-sensitive settings. This file contains static storage for one recorder. Include it in a single C translation unit. To use more recorders make distinct objects and storage, as in target/audio_index.c. Never share a recorder between simultaneous writers.

## 2. Build the library separately from the viewer

Use this clean source tree on a trusted Windows x64 development host. Requirements are a licensed QNX SDP 8 toolchain with x86_64 support, a corresponding test guest, Node 24 for the CLI and Python with the .NET Framework compiler for rebuilding the viewer. No npm or pip install. From PowerShell in the extracted source root.

```powershell
.\tools\application.cmd
.\tools\check-contract.cmd
python -I tools/build.py
node --test tests/*.test.js
python -I tests/application_reference.py
```

The first command uses QNX_SDP or the qnx800 directory under your Windows user profile. It compiles target/rts3.c to out/librts3.a and links out/audio-index and out/watch-index. The second compiles the supplied example presets and the tutorial code below together as a translation unit. Stop on any error. No SDK, generated target binaries or target libraries belong in the review zip.

## 3. Wire a serial pipeline

Keep the generated header beside your C file. Use the following outline with the three-phase preset only. Provide the application-specific operations and the previously generated capture_spec.h. The complete executable reference is the thumbnail function in target/audio_index.c. Check every result and discard a failed output. The example below reserves a future epoch with overflow protection and reads scheduling metadata without changing policy.

```c
#include "capture_spec.h"
#include <pthread.h>
#include <sched.h>
#include <time.h>
#include <errno.h>
extern int render_tile(unsigned);
extern int average_tile(unsigned);

int collect_tiles(FILE *output) {
    rts3_session run = {"thumbnail","edit1","attempt01","guestA","tiles256",0,0};
    struct sched_param sp;
    int policy;
    if (pthread_getschedparam(pthread_self(), &policy, &sp) ||
        policy < 0 || sp.sched_priority < 0 ||
        rts3_now(&run.epoch) || rts3_resolution(&run.resolution) ||
        run.epoch > UINT64_MAX - UINT64_C(150000000)) return 1;
    run.epoch += UINT64_C(150000000);
    if (capture_spec.phases != 3 ||
        rts3_init(&capture_rec, &capture_spec, run.epoch, capture_slots,
                  sizeof capture_slots / sizeof capture_slots[0],
                  (unsigned)policy, (unsigned)sp.sched_priority)) return 2;
    for (unsigned i = 0; i < capture_spec.count; ++i) {
        uint64_t ns;
        if (rts3_release(&capture_rec, i, &ns)) return 3;
        struct timespec due = {(time_t)(ns / 1000000000), (long)(ns % 1000000000)};
        int rc;
        do {
            rc = clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &due, NULL);
        } while (rc == EINTR);
        if (rc || rts3_mark(&capture_rec, i, 0) ||
            render_tile(i) || rts3_mark(&capture_rec, i, 1) ||
            average_tile(i) || rts3_mark(&capture_rec, i, 2)) return 4;
    }
    return rts3_write(output, &run, &capture_rec, 1, 0);
}
```

Select new revision and run IDs for each edit and trial. The caller must check stream closure and the return code. Use the existing release mechanism in a real application. Adding a second wait or moving the deadline after recording changes the question. With the toolchain environment loaded, the translation unit can be compiled with `qcc -Vgcc_ntox86_64 -std=gnu11 -Wall -Wextra -Werror -Itarget -c my_tiles.c -o out/my_tiles.o`. Link that object with the caller, tile functions and out/librts3.a.

## 4. Follow a native service request

Read target/audio_index.c. Two clients generate bounded PCM blocks and verify peak and sum of squares independently. A single private channel receives both series. Each client uses its own connection and recorder. The service correlates stream and index, returns its own timestamps by value and never writes into client storage. QNX message order between clients is deliberately unspecified.

1. Use the shared monotonic epoch to derive release. Record actual start and a marker before the timeout guard and synchronous MsgSend.
2. On the server read time just after MsgReceive, after reduction and before MsgReply. Include stream and job IDs in the reply. Reject malformed requests and unexpected sequence.
3. Read the client return timestamp immediately. Verify IDs and result, then insert the saved marks in chronological order with rts3_mark_at. Use one clock domain. Two machines with unrelated monotonic clocks cannot supply these intervals.
4. Stop and join writers. Call rts3_write once on the array of recorders. A nonzero exit, timeout, failed flush, incomplete file or mismatch invalidates the trial. The timeout guard can limit blocked operations. It cannot guarantee precise wake times.

Transfer only your own executables by your approved local route to a fresh private guest scratch directory. Verify their digests against Get-FileHash on Windows, for example with `openssl dgst -sha256 audio-index` inside the guest. Use new output names each time. No network listener is required.

```sh
chmod 700 audio-index watch-index
./audio-index test > synthetic-wire.json
./audio-index tiles tiles01 > tiles01.json
./audio-index v1 before01 > old01.json
./audio-index v2 after01 > new01.json
./watch-index clean local01 > summary01.json 2> verdicts01.txt
```

Check each exit code immediately. Audio mode 10 indicates an unexpected missed-job set and 11 indicates failure to observe required overlap. Keep failures and investigate. v1 deliberately waits longer before submitting one block. v2 removes the extra wait. Policy and deadline stay unchanged. The target-only observer writes a separate stream of completed-job decisions to stderr while collection continues. Keep it private. A slow sink can delay the observer. It never overwrites a job or waits on the writer for acknowledgment. Check the final archive and process status before relying on provisional lines.

## 5. Analyze a safe synthetic pair on Windows

In Files choose **Full studio** to open the offline browser companion, then **Audio indexer**. In synthetic left #001 the response is 213 ms, deadline 150 ms and overrun 63 ms. Preparation is 143 ms above budget. Other intervals use 80 ms less than allocated. Follow the overlapping right request. An overlap is a time intersection, with no proof of contention. Return to left #001. Open **Revision review**. Verify comparable work and choose **Compare v1:v2**. The candidate response is 48 ms. The 165 ms reduction matches the edited interval. Inspect new misses across all streams before drawing conclusions. These figures are invented examples only.

In the Windows interface use Original and Revision. For CLI practice use the portable examples or create synthetic files from the source root. cmd redirection preserves ASCII bytes on Windows PowerShell 5. Start in a new working copy to preserve existing outputs.

```powershell
cmd /c "node tools\sentinel.js example v1 > out\old.json"
cmd /c "node tools\sentinel.js example v2 > out\new.json"
node tools/sentinel.js analyze out/old.json --stream left --id 1
node tools/sentinel.js check out/old.json --after out/new.json --allow-revision v1:v2 --stream left --id 1 --json
```

Remove the permit and expect exit 3. Swap only the revision order and expect the same refusal. A single-file check on v1 returns 1 even with --stream right. Change the environment ID in a disposable synthetic copy and confirm consent cannot override that mismatch. See APPLICATION-FORMAT.md for the complete contract.

## Debugging and exercises

- Missing header or unknown archive usually means the SDP environment, include path or build order is wrong. Build the library again in a fresh folder. Never download someone else's target library.
- An order error can indicate an early wake, a reused phase, mismatched job ID, overlapping work on a serial client or a foreign time domain. Preserve the failed attempt. Do not reorder timestamps to make a job pass.
- If the compatibility check fails, examine workload, origin, environment, resolution and every stream definition. Keep changed contracts as separate experiments.
- Design a third operation from your own experience. State its externally meaningful finish point and justify the allocation without looking at the output first. Run a controlled intervention and a negative control. Predict the result before checking the report. Explain which competing explanations would need a separate kernel trace.

Public references include QNX [clock_gettime](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/c/clock_gettime.html), [clock_nanosleep](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/c/clock_nanosleep.html), [MsgSend](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/m/msgsend.html), [MsgReceive](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/m/msgreceive.html), [MsgReply](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/m/msgreply.html) and [TimerTimeout](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/t/timertimeout.html).
