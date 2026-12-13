# What each nanosecond means

**Review scope**  ·  Private technical verification by Codex. This report concerns synthetic data and the computation performed by this source. The independent algorithms below are internal checks. They do not establish an independent person's review, a timing bound or a scheduler diagnosis.

## Start with one missed deadline

Choose **Original**. The synthetic audio example uses a common monotonic epoch. Stream **left**, job **1** (IDs start at zero), has period 400 ms, relative deadline 150 ms, and scheduled release 400 ms after the epoch. The absolute due instant is 550 ms after that epoch. The return marker is 613 ms after the epoch. The response is 213 ms, signed slack is −63 ms, and the miss is 63 ms. The table uses milliseconds for readability. The data contains integer nanoseconds.

| Elapsed interval | Observed | Budget | Deviation | Running total |
|---|---:|---:|---:|---:|
| Release → actual start | 2 | 25 | −23 | 2 |
| Start → submission marker | 198 | 55 | +143 | 200 |
| Submission → server receipt | 2 | 15 | −13 | 202 |
| Receipt → work complete | 7 | 25 | −18 | 209 |
| Completion → reply intent | 1 | 15 | −14 | 210 |
| Intent → observed return | 3 | 15 | −12 | 213 |
| Total | 213 | 150 | +63 | 213 |

The first strictly late endpoint is **prepare**. Its positive deviation is 143 ms. Other intervals use 80 ms less than allocated. The net is 63 ms. The nested request-to-return interval is 13 ms, already in that 213 ms. These observations could include waits, execution, preemption and measurement overhead. The intervals alone cannot separate them.

Pin Original. Load Revision. Review the conditions, then compare. The matched preparation interval becomes 33 ms. All five other intervals are unchanged. The candidate response is 48 ms, slack +102 ms, change −165 ms. Across both streams, misses change from 1/12 to 0/12, or −8⅓ percentage points. This is a recorded synthetic pair. The arithmetic exercise of replacing **only** the 198 ms duration with its 55 ms allocation gives 70 ms and +80 ms slack. These are distinct questions.

## Definitions and implementation map

In the formulas below E is the epoch, O the stream offset, P the period, D the relative deadline, i the zero-based job ID, r the scheduled release, d the absolute deadline, t₀ the actual start and tₘ the last mark. A budget belongs to the interval **ending** at its mark. Use a common clock and keep guest timestamps separate from Windows elapsed connection limits. Absolute stamps have no calendar meaning.

| Quantity | Independent definition | Implementation |
|---|---|---|
| Release and deadline | r = E + O + iP. d = r + D. D is positive and at most P. Legacy records contain both instants and must match the grid. | target/rts3.c rts3_validate and rts3_release, host/application.js contract and parse, host/engine.js parse |
| Observed duration | Set t₋₁ = r. wₖ = tₖ − tₖ₋₁ for k = 0…m. All widths are nonnegative. Response R = Σwₖ = tₘ − r. Start delay is w₀. | Both parsers, tools/frames.js parseJob |
| Deadline verdict | Slack S = d − tₘ = D − R. A miss requires S < 0. Overrun = max(0, −S). Exactly due meets. | host/engine.js diagnose, host/application.js parse |
| Timing budgets | Σbₖ = D. xₖ = wₖ − bₖ. G = Σmax(0,xₖ). U = Σmax(0,−xₖ). G − U = R − D. All equal largest positive deviations are leaders. First crossing is the first tₖ strictly greater than d. | diagnose, applications.explain |
| Miss fraction | Missed valid jobs divided by valid jobs. No valid denominator means unavailable. Combined rates pool jobs. A missing transaction cannot count as on time. | Both parsers, tools/sentinel.js summary and appInfo |
| Start-spacing deviation | (t₀ᵢ − t₀ᵢ₋₁) − P, equal to consecutive start-delay difference. The planned grid itself has zero variation by definition. No independent actual release sample is recorded. | Both parsers, job.jitter |
| Carry | max(0, preceding observed finish − r), included in start delay. Missing immediate neighbor gives no value. Connected service records can further constrain a replay. | Both parsers, legacy afterPrior |
| IPC | Return − submission marker. Legacy client + service elapsed work sums two noncontiguous phases. Gate split is max(0, receiver intent − submission) and receipt − max(submission, intent). Intent is before entering MsgReceive. | host/engine.js parse and evidence, host/application.js parse, target/lab.c service and transact |
| Concurrent clients | Intersect half-open [start, finish) pairs from different streams. Length = max(0, min(ends) − max(starts)). Touching or empty lifetimes contribute zero. Summed intersections can double-count time. | applications.overlaps |
| Ordered samples | Sort durations numerically. Median averages the central pair for even n. Minimum and maximum use the endpoints. p95 is the smallest sample whose empirical CDF reaches 19/20, rank ceil(19n/20) for n ≥ 20. No extrapolation. | host/engine.js stats |
| Moments | Mean = ΣR/n. Population variance = (nΣR² − (ΣR)²)/n². SD is its square root. Exact sums, variance numerator and denominator are retained. A zero spread stays zero. | stats, tests/evidence.py distribution |
| Revision | Match key and ID after the schema, completeness, metadata, stream contract, run ID and directed revision checks. ΔR = candidate − baseline = ΣΔw. Recovered = late to met. Regression = met to late. Δpp = 100(new − recovered)/valid. | applications.compare, host/engine.js compare, tools/sentinel.js applicationCommand |
| Timeout | An explicit ETIMEDOUT is separate evidence. A before/after bracket yields after − before. Difference = bracket − requested guard. No completed response, slack, overrun or rate for that transaction. Missing input alone is not a timeout. | target/send.c timeout_demo, target/timeout.c probe_timeout, host/engine.js parseTimeout, tools/frames.js Feed, tools/desk.js snapshot |

### What a hypothetical cut can establish

The laboratory computation in **host/engine.js reduction and substitute** freezes external marks. Replacing interval i by w′ shifts its ending mark and all subsequent measured marks by w′ − wᵢ. Release, due, external receiver intent and neighboring transactions remain fixed. Compare R′ = R + w′ − wᵢ with D. A cut is bounded by wᵢ, additionally by the gap from the previous return to start if it moves start, and by receipt minus receiver intent if it moves receipt. The minimum remaining miss is max(0, overrun − maximum cut). A longer substitution also has to respect the next service intent and client start as applicable, the one-hour span and unsigned range. A violated constraint makes a result inconsistent. Gaps make this bound conditional.

Schema 3 shows a simpler sensitivity calculation. It removes at most one largest positive excess with everything else fixed. The displayed remainder is max(0, overrun − max(0, max(x))). It does not solve the serial constraints. No hypothetical change is counted as a measured recovery.

### Precision and quality

- Timestamp strings are parsed as unsigned decimal integers, maximum 18,446,744,073,709,551,615. Absolute arithmetic stays in BigInt or checked uint64. One hour is 3,600,000,000,000 ns. Subtract before converting widths to Number. A long list of valid widths can have a sum above 2⁵³. Aggregate sums and squared moments use integer arithmetic.
- Conversion uses 1,000 ns per µs and 1,000,000 ns per ms. Numeric comparisons use original quantities before formatting. Central pairs can give half a nanosecond. Axis coordinates, rates, mean and SD are display approximations. Binary floating-point decimal tie rounding is not a decision rule. Consult the integer fields, sample count and exact variance fraction for reproducibility. Resolution alone does not bound error.
- Invalid fields and unrepresentable grids are rejected. Reordered events are indexed by keys. Missing, duplicate, reversed or overlapping serial evidence is excluded, accounting loss makes the run incomplete, and incomplete pairs never earn a passing policy decision. Reordered valid events may still yield a complete capture. The stream, revision and environment are supplied assertions.
- The native illustrative waits use ordinary monotonic times far from uint64 wrap. The general recorder validates its release grid. This does not prove that every illustrative unchecked constant addition would work near clock wrap.

## Repeat the calculation audit

From a clean source root with Node 24 and Python 3.13 available, run the following. Do not use Python optimization flags.

```powershell
python -I tests/oracle.py
python -I tests/application_reference.py
python -I tests/selection_reference.py
python -I tests/evidence.py
```

| Suite | Coverage observed in the private branch |
|---|---|
| oracle.py | 126 synthetic captures, 14,903 transactions, 89,418 budget substitutions, 252 distributions |
| application_reference.py | 70 generated pairs, 12,872 jobs, 42,559 interval changes, 1,510 directed intersections, 526 distributions |
| selection_reference.py | 1,220 displayed selections, 5,795 interval displays, eight timeout brackets, 28 distributions |
| evidence.py and evidence-bridge.js | 729 tiny-grid combinations, 2,187 lab jobs, 38,961 width trials, 26,244 budget and matched substitutions with 1,457 conflicts, 487 distributions, 32 timeout cases, 1,729 jobs and matched text reports, 8,645 wire-to-view interval comparisons, 4,972 directed intersections, 95 actual CLI invocations |

The new Python audit (seed 360512) constructs valid neighboring records and enumerates replacement widths independently. It sweeps endpoint events for overlaps, computes integer-centered moments at 80-digit precision, checks floating outputs within one spacing of the independently rounded result and constructs wire bytes itself. It compares provisional and reconciled selections, CLI policy boundaries and the export text generator. Only the synthetic in-memory wire uses the parser's required target-origin tag. Counts overlap across tests. No aggregation into a fictitious number of unique real observations. These checks cannot prove every input, platform, rendered glyph, timer or deployment correct.
