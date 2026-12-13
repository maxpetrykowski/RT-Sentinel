# Assurance review • private competition build

This is an engineering audit, not a certification, formal proof or third-party attestation. The additional reference implementations were produced by Codex and use separate algorithms.

## Evidence chain

1. Only use an application and development guest you control. Hardware time and VM time are not interchangeable. Keep the guest private. The paired Windows host, user, OS, runtime, local installation, guest and out-of-band exchange must be trusted. Host-only subnet membership cannot establish isolation by itself.
2. Application marks have a common monotonic clock. Each writer owns bounded storage. Serial order and identifiers are contractual. Use a separate recorder for overlapping clients. Release-store and acquire-load publish completed rows, and a separate observer can perturb timing. The example's small future-epoch and wait additions assume an ordinary monotonic clock far from the uint64 ceiling. The recorder checks the representable release grid. No public overhead or timing guarantee is asserted.
3. Windows validates the runtime and embedded hashes before launching separate workers. The package manifest additionally covers the examples and instructions. Neither manifest authenticates its own distributor. Compare an independently obtained archive hash. Protect the directory from modification. Hash verification does not eliminate local replacement races. The user must verify any manually selected runtime.
4. The file picker admits bounded local files. The worker uses strict UTF-8, limited syntax, unsigned timestamp strings, explicit schemas and bounded event counts. Its command interface has no network operation. Node 24 permission restrictions reduce available APIs but are not a malware sandbox. No untrusted code is loaded by design. The optional offline page uses hashed inline code and a connect-none policy. Browser settings, diagnostics, extensions, OS paging, crash dumps, user copy and screen capture remain outside the application.
5. Windows accepts one expected peer on a checked 192.168.56.x address, with port 49152–65535. The guest verifies the Windows certificate file hash, single canonical PEM and hostname. It uses TLS 1.3 with fatal verification errors. The receiver requests a client certificate. General CA verification on the server is replaced by a mandatory exact SHA-256 leaf check following TLS proof of possession. This explains the explicit server option in receiver.js. No application reader is attached before version, fresh handshake, pin and validity checks. A peer might see a handshake complete before rejection. Failure is terminal. Never set a trust override to make the TCP tests pass.
6. One complete row or framing transition must arrive to renew inactivity. Partial bytes do not extend it. Non-final lines are limited to 1,024 bytes before buffer growth. The final JSON is limited to 5 MiB, total framed input to 16 MiB, the plan to 32 streams, 10,000 jobs and 80,000 events. Unknown keys, missing or extra fields, wrong order, duplicate rows and conflicting final evidence cannot establish a successful run. A terminal X accepts the next job only. A timeout bracket is not a completed response.
7. A final F document must match the SHA-256 of every canonical streamed job. Z plus stream end is required. A valid sender can misstate identity or workload. The receiver does not attest the target or distinguish maliciously renamed old evidence. The replay set holds 512 accepted identifiers per live worker. New identity does not bypass that set. It is lost on worker exit. A different peer requires fresh pairing. One connection at a time limits resource use but cannot guarantee availability.
8. Held text is an explicit, bounded selection. A reviewed pair contains both sides for the same key and job. A timeout record omits provisional jobs. A failed or incomplete capture cannot become a baseline or held comparison. Pending or incompatible revisions have no matched baseline text. History never crosses into a different analysis process. Forget or close drops references but cannot securely erase immutable strings from memory.

## Arithmetic cross-checks

| Quantity | Reconstruction or invariant | Independent check |
|---|---|---|
| Release, due, clocks | Epoch + offset + job × period, then add D. Parse with unsigned 64-bit bounds. Subtract timestamps as integers before conversion to bounded durations. | application_reference.py, selection_reference.py, refinement.test.js |
| Response and overrun | Finish − release. Slack D − response. Equality meets. Overrun max(0, −slack). Rates use only valid jobs. Missing jobs invalidate completion. | oracle.py, application_reference.py, selection_reference.py |
| Phase costs | Adjacent differences from release. Sum equals response. Subtract budgets and sum to −slack. Include all positive ties. Identify the first strictly late endpoint. Negative deviations offset positives. | application_reference.py, adversarial-app.test.js, selection_reference.py |
| IPC, carry and variation | Return − submission is nested. Adjacent release-delay difference is jitter. Carry uses preceding finish relative to the next release. Missing neighbors make it unavailable. Receipt intent can constrain a substitution. | oracle.py, application_reference.py, constraints.test.js, reduction.test.js |
| Concurrent work | Positive intersection from maximum of starts to minimum of finishes. Touching endpoints have no overlap. No CPU or contention inference. | application_reference.py and application.test.js |
| Distribution | Numeric sort, median of central pair, nearest rank ceil(0.95n) for n ≥ 20, otherwise no p95. Exact sums and variance numerator nΣx² − (Σx)² with denominator n². Mean splits the integer quotient and remainder before floating display. Standard deviation uses population variance. | Python statistics and rational fractions in the reference suites. Floating quantities have explicit tolerances. |
| Substitution | Change only one interval, shift affected ends, test external constraints and report remaining shortfall. A hypothetical calculation is not a measured change. | oracle.py, reduction.test.js and constraints.test.js |
| Comparison | Require complete compatible captures. For changed v3 revisions require exact reviewed transition. Match key and job, compute candidate − baseline, count both directions and percentage-point shift. | application_reference.py, selection_reference.py, studio.test.js |
| Presentation | Chart uses per-job response divided by positive deadline. Bars scale within the current page. Exact text is authoritative. Parse signed displayed units back to integer ns, check selected pair and before/after guard subtraction. | selection_reference.py, browser.js and Checks.cs |
| Timeouts | Identity, operation and observed error bracket. Do not count as zero latency. Sender guard, accept wait, handshake, session and idle limits answer different questions. | security.test.js, refinement.test.js, selection_reference.py and independent target exercises |

## Reproduce separately

Follow the README first. Use a fresh test output directory and retain every failure. The host tests require trusted Windows PowerShell for ephemeral certificates. No script execution policy changes or installed root certificates are required. For the following commands run from the source root with RTS_LOOPBACK absent.

```powershell
node --expose-gc --max-old-space-size=200 tests/live-memory.js legacy extended
node --expose-gc --max-old-space-size=200 tests/live-memory.js live extended
node --expose-gc --max-old-space-size=200 tests/soak.js
Start-Process -WindowStyle Hidden -Wait -PassThru -FilePath .\out\LiveQA.exe -ArgumentList '--retention'
```

The extended flag means 96 iterations. The original 24-iteration mode remains the default. Check the first and last ten medians using the original 8 MiB warning and 160 MiB heap and 470 MiB RSS ceilings. Each 10,000-job cycle checks weak references immediately and after one second. The Windows study uses 60 return cycles, 120 switches, explicit collections and host-process counts. It does not measure the whole machine or every child simultaneously. The TLS soak uses real TLS on paired in-process streams, 480 reconnects then two 530-job streams. Neither is an all-night production test. Forced GC influences the measurements.

### Independent limits and longer exercises

The calculation report in CALCULATIONS.md covers tests/evidence.py as well as the earlier references. The per-worker replay capacity remains 512 origin/run pairs. tools/frames.js rejects an unrepresentable future grid and tools/desk.js avoids assigning a conflicting guard to a job. Keep all provisional observations separate from completed captures. Use fresh outputs and trusted local Node 24 without runtime overrides.

```powershell
node --expose-gc tests/cohorts.js
node --expose-gc tests/extended-soak.js
python tools/qa.py --profile
python tools/qa.py --edge --profile
```

The balanced active-file stress guard has failed. Preserve that result and the raw phase readings. It is a separate metric from the delayed, post-collection footprint. The extended soak takes over three and a half hours in one uninterrupted process and uses synthetic in-process streams. A power transition can invalidate a study. Do not bypass security or expiry to finish it.

### Windows TCP differential


Only in an approved local test environment run the following synthetic checks separately.

```powershell
node tests/local-tls.js
node tests/differential.js
$env:RTS_LOOPBACK='1'
try { node --test tests/link.test.js } finally { Remove-Item Env:RTS_LOOPBACK }
```

The local diagnostic uses four one-shot attempts on IPv4 loopback with ephemeral identities, client-side trust, hostname verification and an additional required server pin. It alternates production and stricter mutual CA controls. A passive runtime-specific observation records only whether the presented leaf matches. The early event is for diagnosis only. Authentication never depends on it.

On one Windows host both generated certificates verified locally. All four attempts observed a different presented certificate, UNABLE_TO_VERIFY_LEAF_SIGNATURE and server ECONNRESET. No application row was accepted. Two of four real TCP groups failed. Both expected authenticated traffic. This establishes a discrepancy before application parsing. It does not establish which component changed the presented leaf. Stop there and ask an authorized administrator to review the configuration. Do not disable inspection, accept an extra trust anchor, change the verified hostname or relax a test. Two additional three-pair differential batches found six accepting memory controls and six rejected TCP controls with changed public keys and mismatched signatures. Test any separately authorized private route on its own terms.

## Accessibility and first use

The browser tests check one main heading, unique IDs, named and keyboard-reachable controls, table headers, status region, keyboard behavior, restored focus and layout across Chrome and Edge. Requested sizes include 1366×850, 960×720, 600×800, 1280×760 at 1.5 and 420×735 at 2. See logs for actual effective dimensions. The native checks inspect control names, selected chart text, mnemonics, source changes, stress-file load, error recovery, held evidence and narrow layout. The Windows shell uses scrollbars below its minimum canvas. The text view duplicates chart values. LATE and MET supplement color. Active mode has a check mark. Read the complete record with F6. Additional display checks use 320 through 1360 CSS pixels and forced colors. Native UI Automation TextPattern can read the multiline evidence on the test machine. A one-monitor 96 DPI check cannot establish behavior under scaled displays. Nominal color samples were checked separately.

Manual work remains. Run Windows Narrator and a second assistive client independently. Test 125%, 150% and 200% OS display scaling, enlarged system fonts, both contrast themes, full keyboard-only setup and long metadata. Verify exact error announcement, Escape behavior, visible focus, chart equivalents and return focus after dialogs. Measure time to first useful diagnosis with an independent developer. Synthetic headless tests and nominal sRGB calculations do not establish accessibility conformance. Preserve any stall even when other runs are quick.

## Inventory and limits

No third-party modules are vendored. The source uses the Node standard library, Python standard library, Windows Forms, .NET Framework and Windows CNG through local Windows PowerShell. Windows browsers, Node, Python, QNX SDP, the guest operating system, OpenSSL and VirtualBox are separately acquired prerequisites under their own terms. The build and review scripts use no package installation. The static review detects unexpected dependencies, selected credential patterns, CSP changes and unwanted browser calls. It is not a CVE scan or a license opinion. Obtain current supported software under your own authority. See the rights review notice in PROVENANCE.md.

Public references include [Node TLS](https://nodejs.org/docs/latest-v24.x/api/tls.html), [Node permissions](https://nodejs.org/docs/latest-v24.x/api/permissions.html), [OpenSSL client](https://docs.openssl.org/3.0/man1/openssl-s_client/), [Microsoft runtime checks](https://learn.microsoft.com/en-us/dotnet/framework/migration-guide/how-to-determine-which-versions-are-installed) and [QNX TimerTimeout](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/t/timertimeout.html).
