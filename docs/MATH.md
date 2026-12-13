# Timing mathematics and verification

> Legacy laboratory arithmetic. See [the numerical review](CALCULATIONS.md) for all current profiles.


## 1. What is measured

One periodic client, one service thread and one monotonic clock. A capture describes one serial request stream. Units are integer nanoseconds. Denote a scheduled release by r, the first client work mark by s, the pre-send mark by u, receipt by v, service processing completion by w, reply intent by q and the first mark after MsgSend returns successfully by f. Release and deadline are calculated instants. The five inner boundaries and the return are observed by application code.

For an ordinary, complete transaction, r ≤ s ≤ u ≤ v ≤ w ≤ q ≤ f. A deadline can fall anywhere after release. Never append it as a final chronological measurement. With period P and six positive allocations b₀ … b₅,

- rᵢ = r₀ + iP, D = Σbₖ, 0 < D ≤ P, d = r + D
- Response R = f − r. Start delay L = s − r. Signed slack S = d − f = D − R.
- Overrun O = max(0, f − d). A miss means **f > d**, never f ≥ d.
- The six intervals are x = (s−r, u−s, v−u, w−v, q−w, f−q). Summation cancels all interior marks exactly, so Σx = R.
- Signed deviations eₖ = xₖ − bₖ give Σe = R − D = −S. Largest contributor means largest **positive deviation from allocation**, including ties. It need not be the longest interval. Multiple excesses are possible. Negative deviations offset positive ones.
- The round trip f−u equals x₂+x₃+x₄+x₅. Service residence q−v equals x₃+x₄. Combined client and service work is x₁+x₃. These derived quantities overlap. None can be added to the six intervals as another component.
- Signed spacing deviation (sᵢ−sᵢ₋₁)−P = Lᵢ−Lᵢ₋₁. Prior occupancy C = max(0,fᵢ₋₁−rᵢ). For this serial client, sᵢ ≥ fᵢ₋₁. Therefore 0 ≤ C ≤ Lᵢ. Lᵢ−C is the remaining start gap. This is an accounting split of L, never a separate cost. First or nonconsecutive records have unknown spacing and carry. Work overlapping across a prior accepted return and a new actual start contradicts this model. Such rows are excluded and comparisons blocked. Concurrent streams need separate captures or a future stream-aware schema.

A missing return cannot establish final response or final lateness. Report valid count, total count, exclusions and any loss. The rate is observed misses divided by valid complete transactions. An empty denominator is unknown. Never count excluded work as success. A single anomalous record is evidence about that row only.

## 2. What is not measured

Every mark is a point on elapsed monotonic time. The recording does not partition actual CPU execution, blocked time, runnable waiting or host pauses. A deliberate wait changes elapsed time. It does not measure CPU demand. A send-to-receipt interval can include timeout setup and both application boundaries, not just queueing. A reply mark precedes MsgReply. A later client return does not identify a specific intervening action.

[clock_gettime](https://qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/c/clock_gettime.html) distinguishes elapsed and thread CPU clocks. [clock_getres](https://qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/c/clock_getres.html) reports clock resolution. Neither the nanosecond field width nor the resolution bounds acquisition error. [Absolute sleeps](https://qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/c/clock_nanosleep.html) may overshoot. The recorder costs time, especially at clock reads, timeout setup and message copying. Export follows the run. No overhead correction has been applied.

If independent calibration established bounded timestamp errors ε₁ and ε₂, an interval error is bounded by ε₁+ε₂ via the triangle inequality. Adjacent measured intervals share boundary errors. They are not generally independent. Summing them cancels shared interior errors. No such calibration exists for this lab. Classification uses recorded integers only. Values near a boundary deserve a repeated observation and an uncertainty warning, not a numerical confidence score.

## 3. Statistics

Sort valid samples ascending, retaining duplicates. Minimum and maximum are observations. A measured maximum is not a guaranteed worst-case execution time. For n > 0 the median is the center order statistic, or the midpoint of two central values. Mean is T/n with T = Σx. The population standard deviation describes the captured set, with no inferential claim and no n−1 correction. Let Q = Σx². Then

    σ² = (nQ − T²) / n²
    σ  = sqrt(σ²)

Compute T, Q and nQ−T² in integer BigInt before division or square root. The exact variance fraction and sum accompany the rounded descriptive statistics. Conversion to floating point is limited to derived approximations and display. A singleton has SD zero and no p95. For n ≥ 20, p95 is the sorted value at **one-based** rank ⌈95n/100⌉, with no interpolation. For 20 samples 1…20 this gives 19, for 21 samples it gives 20. Suppression below 20 is a presentation rule, not a sufficiency guarantee. No confidence interval is supplied. Repeated jobs can be serially correlated, and systematic injections are not random draws from a deployment population.

Absolute timestamps are decimal strings bounded by 2⁶⁴−1. Contract arithmetic and origin subtraction use BigInt. A row or duration over one hour is outside this schema. Accepted relative values, differences and individual substitutions fit the exact-integer range of binary64. Median may be a half nanosecond. Never compute the release grid or sum a large distribution in ordinary JS Number. The 10,000-row near-constant check exercises both aggregate precision and cancellation.

## 4. Synthetic pencil check

Take P = 60 ms, D = 30 ms, b = (4,8,2,8,5,3) ms. Set an arbitrary origin r above 2⁵³ ns. Relative marks in ms are (0,2,8,9,15,34,36). These are invented inputs.

- x = (2,6,1,6,19,2). R = 36 ms, L = 2 ms, S = −6 ms and O = 6 ms.
- e = (−2,−2,−1,−2,+14,−1). The +14 ms reply hold excess is partly offset by 8 ms elsewhere.
- Round trip is 28 ms. Processing marks cover 12 ms. Adding them to 36 would double-count.
- Replace only interval k by a nonnegative budget or the corresponding value from a compatible correction. R′ = R − xₖ + yₖ and S′ = D − R′. Using 5 ms for the hold gives R′ = 22 ms, slack 8 ms. This is arithmetic sensitivity under fixed other intervals. It cannot predict changes to synchronization, future jobs or scheduling. An increase is possible. Never confuse this with a measured corrected run.
- If f = d exactly, the request is on time. If f = d+1 ns it is late even when labels would round together. For sample responses 10, 12, 12 and 14, the mean and median are 12, population variance 2 and SD √2. No p95 is displayed.
- A baseline with 2 misses in 4 and a matched correction with 1 miss in 4 changes by −25 percentage points. If the correction also newly fails an originally good request, the aggregate can obscure a regression. Count new misses and recoveries separately.

## 5. Independent checks

Run python -I tests/oracle.py. Python uses its own seeded generator, integers, Fraction, statistics.mean, statistics.pstdev and rank indexing. It sends only synthetic inputs to a separate Node process and compares per-row values, all six substitutions and two distributions per capture. Median, exact sums, variance rationals and integer metrics must agree exactly. Final approximate means and SDs use relative tolerances 3×10⁻¹⁶ and 4×10⁻¹⁶ respectively, with 10⁻¹⁵ absolute floor. Seed 24087 covers 126 captures, 14,903 transactions, 89,418 substitutions and 252 distributions. Separate adversarial checks in tests/boundary.test.js exercise malformed encodings, accounting gaps, unsigned limits, serial overlap and pair identity. This is independent calculation logic written by the same AI, not outside expert certification.

## 6. Consistency of an arithmetic substitution

Let Δ = yₖ−xₖ. Hold r, d and every external record fixed. Shift all inner boundaries and the completion after interval k by Δ. The raw sum remains useful even when the resulting timeline contradicts another observation. An earlier hypothetical start must still follow the preceding known client return. A hypothetical receipt cannot precede its own unshifted receive-intent mark. A later reply intent cannot follow the next observed service receive intent, and a later return cannot pass the next client start. The one-hour response range and unsigned timestamp range still apply. Equality at a boundary is permitted. The UI suppresses the hypothetical late/spare badge on conflict and displays the arithmetic result with the conflicting constraint. For example, replacing a long send-to-receipt phase with a short allocation while retaining a late receive intent can put receipt before intent. Real correction would have to change more than that one measured interval.

The parser also excludes a receive intent earlier than the previous accepted reply intent on the same serial service. It may precede the prior client return, because the server can proceed before the previous client resumes. Missing neighbors leave unknown constraints. A lack of conflicts establishes only consistency with these recorded inequalities. Replacing an interval with an observed paired value is still a hypothetical hybrid. Real scheduling, timeout settings, unmarked events and later arrivals can invalidate it.

The investigation view shows Σ max(0,eₖ) less Σ max(0,−eₖ) to explain gross excess versus final overrun for each missed deadline. The first mark strictly beyond the deadline is a witness, not a cause. A warning within one reported clock resolution is a prompt to repeat the measurement and calibrate uncertainty. It does not change the discrete verdict or assert an accuracy bound.

## 7. Invariance checks

Run `node --max-old-space-size=160 tests/relations.test.js --batch 710000 5000` to repeat 5,000 synthetic pairs with 191,568 matched positions. A deterministic generator makes nonnegative phase widths, serial occupancy and optional pre-release receiver marks at three scales. An F label is deliberately allowed to contain regressions. The following checks must hold.

- Translate all marks so the largest reaches exactly 2⁶⁴−1. Shuffle arrival order. All relative observations, distributions, verdicts and explanations must remain equal.
- Directional transitions must reconcile the count difference. The sum of the six signed interval changes must equal the change in response. Replacing one phase with its matched counterpart must equal summing the other five and that counterpart.
- Delete a return and declare one loss. One ID must be excluded and no comparison can pass. Duplicate a receipt independently. Exactly that ID must be excluded.
- Move a processing completion to its receipt boundary. This can change the largest deviation even though response, service residence, IPC and verdict are invariant. Attribution is conditional on marker placement.

The quick test suite also samples seeds 90001–90064. Reproduce a failing seed with --batch SEED 1. This set checks relationships between transformations. It complements the separate Python oracle. It is neither a statistical sample of real users nor proof of universal correctness.

## 8. Can one interval alone close the gap?

Consider reducing interval i by k ≥ 0. Keep the other five elapsed widths, the previous and next records, the scheduled release and any service receive-intent mark unchanged. The end of the chosen interval and every later execution mark move earlier by k. The deadline does not move. Under that **specific model**, R′ = R − k and slack S′ = S + k. The smallest required change for a late request is k = O.

Three ceilings apply to the reduction.

1. k ≤ xᵢ. The revised duration must not be negative.
2. When i = 0 and a previous valid record exists, k ≤ s − f_previous. The same serial client cannot start before its prior return.
3. When i ≤ 2 and a receive-intent mark h exists, k ≤ v − h. Moving receipt earlier than the fixed intent contradicts the evidence.

The minimum of the applicable ceilings is K. Moving a finish earlier cannot newly violate the next request's start. Moving a reply earlier cannot newly violate the next listen. A nonnegative cut satisfying the ceilings preserves all **checked ordering inequalities**. It need not be realizable by a program. The model ignores minimum CPU and kernel work, resource dependencies, future synchronization and effects on other intervals.

- Minimum width = xᵢ − K. Best model slack = S + K.
- Remaining shortfall = max(0, O − K).
- For a miss with K ≥ O, the largest width meeting the deadline is xᵢ − O. Equality suffices. Otherwise there is no width that meets the deadline under the fixed constraints.
- Missing evidence can hide stricter constraints. Results are conditional on known marks. This calculation must never change the measured verdict.

For synthetic E #014, the hold x₄ = 28.214 ms and O = 12.612 ms yield a threshold of 15.602 ms. The return path x₅ = 1.242 ms leaves at least 11.370 ms of lateness even at a zero-width return. For synthetic Q #020 only 0.500 ms separates receive intent and receipt. Shortening the entire request path to budget while keeping that intent fixed would reverse the order of those marks.

Independent test tests/reduction.test.js constructs 756 small integral two-job problems covering carry, early and late service entry, and three different reply holds. For all 4,536 interval choices it enumerates integral cuts 0…9 ns, constructs the changed timestamps, discards invalid orders and compares the surviving limits to the formula. Each phase is at most 8 ns wide in this test grid. All comparisons passed. The larger timestamps are above the exact integer range of Number. Small inputs are an exhaustive check on this finite grid only.
