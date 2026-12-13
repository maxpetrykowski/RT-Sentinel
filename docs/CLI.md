# Local regression workflow

> For multi-stream analysis, revision consent and application flags, use [the application reference](APPLICATION-FORMAT.md) and [tutorial](INTEGRATION.md).

Use Node.js 24 from the source root. The commands in this section target the historical single-stream laboratory format. The application command uses a version 2 envelope and requires a stream for ambiguous IDs. The worked example in [the codelab](CODELAB.md) exercises schema 3. The CLI and GUI share the same parser and math. These examples use only **synthetic** files. Use the explicit encoding shown to avoid shell-dependent redirection. Use a fresh destination and keep controls and corrections together.

```powershell
New-Item -ItemType Directory -Path .\out\examples -Force
node tools/sentinel.js example E | Set-Content -Encoding utf8 .\out\examples\mixed.json
node tools/sentinel.js example E --fixed | Set-Content -Encoding utf8 .\out\examples\corrected.json
node tools/sentinel.js analyze out/examples/mixed.json --id 14
node tools/sentinel.js check out/examples/mixed.json --json
$LASTEXITCODE
node tools/sentinel.js check out/examples/mixed.json --after out/examples/corrected.json --json
$LASTEXITCODE
```

The synthetic E fixture has four misses. Analysis returns 0 and shows the requested evidence. Checking the baseline alone returns 1. Checking the matched synthetic correction returns 0. The correction changes the workload, never the declared deadline. Also try A, B, C, D and Q. T emits a stand-alone observation and cannot be combined with --fixed.

## Exit contract

| Code | Meaning |
|---|---|
| 0 | Analysis completed or every requested gate passed. Analysis alone is not a regression gate. |
| 1 | A check failed, including an observed transport timeout. |
| 2 | Usage, invalid file, encoding, unsupported input, missing record or incomplete coverage. No passing decision. |
| 3 | Incompatible pair or requested statistic unavailable. No passing decision. |

By default check requires zero misses in the evaluated run. With --after it evaluates the correction and additionally allows zero newly late IDs, even when recoveries elsewhere lower the total. Use --max-misses N and --max-new N for explicitly owned thresholds. The latter requires --after. Optional --max-response-ns N and --max-p95-ns N apply a separate upper bound to the evaluated observations. Boundaries are inclusive. These flags do not rewrite source deadlines. Choose thresholds before the run. Keep regression policy, task revision and run inputs under change control. A request selection via --id changes only report detail. One failed gate cannot be canceled by a different improvement.

--json emits version 1 results, exitCode, private flag and a capture summary. For valid pairs it includes recovered and newly missed counts, new IDs, signed change in percentage points and the selected interval changes. The selected request is from the baseline, defaulting to maximum response. For policy checks with --after, inspect after and policy.evaluated. The missRate field is a fraction. T has no successful completions, so rate, misses and ordinary response metrics are null. Distributions include exact decimal sums and variance numerators. Mean and population SD are approximate.

Run node --test tests/cli.test.js to check example generation, thresholds, regression masking, short samples, invalid input, unsupported pairs and timeout policies. Tests start actual CLI subprocesses. A check should block on **any** nonzero status. Do not parse free-form messages for automation. Never route private target evidence into public CI, telemetry or chat.


For a selected late request, JSON includes isolatedReductions in interval order. Each row reports needed, maximumCut, minimumWidth, bestSlack, shortfall and deadlineWidth in ns, the limiting constraints and partial flag. deadlineWidth is null if the isolated change cannot close the gap under the fixed ordering constraints. The field is descriptive only and cannot cause a gate to pass. See [the proof](MATH.md). Existing CLI keys and exit codes are preserved.
