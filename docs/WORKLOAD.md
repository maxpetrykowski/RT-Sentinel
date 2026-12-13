# Design and verify your own timing contract

Keep an independent design log for this individual lab. Codex wrote the instructions. The workload, requirement, implementation, predictions and interpretation are intentionally left to you. Reading or adopting this exercise alone does not establish authorship or eligibility.

## Outcome and preparation

Produce a small noncritical application with a caller-visible result. Add instrumentation without editing the analysis engine. Explain one miss, run a correction and demonstrate one test that must fail. Use a private development guest and a trusted, nonsynchronized workspace for any authentic data. Keep your personal design notes distinct from generated code. Read INTEGRATION.md before compiling and LIVE.md before any connection.

### 1 · Choose a useful operation and sign off your assumptions

Choose something from your own experience. It might turn a stream of input into a display update, compact a bounded queue or answer a request for a computed value. Avoid copying an existing lab or selecting a cutoff after measuring it.

| Decision to make before writing the test | Your own evidence |
|---|---|
| Who consumes the result? What precisely counts as delivered? | Requirement in your words |
| What starts the release grid? Is one job allowed to overlap the next? | Timeline and stream ownership |
| What should happen at the deadline or on a timeout? | Explicit equality case and incomplete outcome |
| Which two or more intervals are meaningful and observable? | Mark each boundary in a sketch |
| Why these budgets, workload, period, count and resolution? | Justify each number from the requirement |
| What is the expected output independent of timing? | Manually derived checksum or functional assertion |
| What will you change? What control must remain unchanged? | Prediction dated before the run |

Record an original design decision in a private note. Do not include credentials or confidential material. Make the baseline and revision independently identifiable. Use a different run ID for each trial. Use a separate key for every independent serial client. If jobs overlap within a single key or use clocks on different machines, stop and redesign the experiment.

### 2 · Predict two boundary cases

Choose a small integer period P, offset O, relative deadline D and epoch E. Work in nanoseconds. Require 0 < D ≤ P and allocate exactly D across the named intervals. For job i compute release E + O + i × P. Write a synthetic example that finishes exactly at release + D. Move only the final timestamp by one nanosecond, without creating a collision with another job. Before opening the software, predict the response, slack, miss flag, first late boundary and excesses for both. Equality meets the deadline.

Use a synthetic copy of examples/tiles.json only as a format reference. Change the full contract, header, events and event counts to match your design. Keep synthetic origin. Preserve the original examples. Complete v3 files open in Files. Full studio can inspect exclusions. The first interval starts at scheduled release. Later intervals start at the preceding mark. Keep indices zero-based. Read APPLICATION-FORMAT.md for all bounds.

### 3 · Implement a private version yourself

Use Build contract in Files. Create two to eight names beginning with start. If using IPC, preserve the fixed six boundaries. Validate and inspect the C header. Connect your own application logic in one translation unit using the recipe in INTEGRATION.md. A generated initializer does not implement the workload. Keep an immutable reference input. Verify functional output before interpreting timing.

From a clean source directory with licensed QNX SDP 8, Node 24 and the x86_64 compiler available, use PowerShell for the following checks.

```powershell
.\tools\application.cmd
.\tools\check-contract.cmd
node --test tests/*.test.js
python -I tests/selection_reference.py
```

The contract check compiles the supplied tutorial and preset declarations. Compile your own program separately using the configured QNX environment. If your source is named my_workload.c and has a main function, here is the corresponding link command.

```text
qcc -Vgcc_ntox86_64 -std=gnu11 -Wall -Wextra -Werror -Itarget my_workload.c out/librts3.a -o out/my-workload
```

Use a fresh private directory in the guest, verify the executable digest and run as an ordinary developer where possible. Only transfer material you own and are permitted to use. Write exactly one document to a private output and check the process and close status. Keep genuine records on approved storage. Use synthetic equivalents for learning, screenshots and discussion. A failed export is an incomplete experiment.

### 4 · Run the controlled change

- First confirm correct application behavior under the original requirement. Record any unexpected failures as failures.
- Introduce one bounded application-level change. Choose its magnitude and insertion point yourself. Never affect unrelated processes. Record the expected crossing and an alternative explanation. For IPC, record both sides using the same guest clock and identity pair.
- Make your correction separately. Keep the contract and input unchanged. Use fresh run and revision identifiers. Alternate baseline and correction order across several trials. Retain all deviations and missing outcomes. Do not suppress first runs or move the deadline.
- Only permit a revision after checking workload, environment, clock, scheduling declarations and boundaries. Check newly late jobs as well as recoveries. A single clean run cannot establish a timing guarantee.
- Design a negative control. Change the declared environment in a synthetic copy. Confirm comparison is rejected. Then remove one event. Confirm the missing job is excluded rather than counted as on time. Finally duplicate one job key or phase and explain why it cannot be counted twice.

### 5 · Test your own work independently

Make a small test that computes the expected release grid and signed differences without importing RT Sentinel. Sum intervals, subtract release from finish directly, and reconcile both answers. Overrun equals max(0, response − D). Sum of all signed excesses equals response − D. The nested IPC duration is part of the response. For a matched job the sum of candidate-minus-baseline interval changes must equal its response change. Check the sign of the miss-rate difference in percentage points.

Write a regression for a failure you discovered. In your private engineering record separate your design, code, data, verification, external contributions and AI assistance. Save a meaningful commit for each personal contribution. Never claim that earlier generated code was personally written.

### 6 · Defend the interpretation

Without looking at a script, explain why a negative slack and a large positive phase excess can have different magnitudes. Explain why a wait or an overlap does not prove scheduler interference. Distinguish a confirmed application timeout from a receiver idle timeout. Name the additional instrumentation or trace you would request to resolve one uncertainty. Decide whether your intervention is repeatable and how much confidence the sample size supports.

A useful deliverable is a one-page design note, your own C implementation, a functional test, a hand calculation and a dated record of mixed or failed outcomes. Keep actual QNX performance or functional evaluation evidence private until separately cleared.
