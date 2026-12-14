# RT Sentinel

**Find the job that was already late before it reached its service.** A Windows investigation tool for application deadlines in software targeting QNX 8.0. Start with a fully synthetic incident. Follow application-owned evidence into a budget calculation and review a corrected revision.

RT Sentinel is an AI-assisted developer tool created for the QNX Global Hackathon 2026. See [provenance](docs/PROVENANCE.md) and the MIT license file for licensing and attribution. No QNX endorsement, hardware timing guarantee or safety qualification is implied. Use only entitled tools and targets.

## Build and open the synthetic investigation

Use a fresh trusted directory on a fixed local Windows x64 drive. Install separately under your own authority a supported Node.js 24 x64 runtime with TLS 1.3, Python 3.11+ and .NET Framework 4.8+ with the x64 Framework C# compiler. Check executable provenance. There are no npm or pip installs. The host needs no guest, internet, cloud account or model for file analysis.

From PowerShell in this source root, check each exit before continuing.

```powershell
node -p "process.versions.node + ' ' + process.arch"
python --version
$env:RTS_NODE = (Get-Command node.exe).Source
python -I tools/package.py
python -I tools/package.py --verify
python -I tools/preflight.py
$p = Start-Process -FilePath .\out\RT-Sentinel.exe -ArgumentList '--verify' -Wait -PassThru
$p.ExitCode
```

Expect exit 0 on a supported system. The package build requires a fresh `out/RT-Sentinel-Private`. For an iterative host build use `python -I tools/build.py`. Launch `out\RT-Sentinel.exe` interactively. F1 shows dependencies and shortcuts. Choose a trusted Node executable if prompted. Keep the whole portable tree together. The build is unsigned. Retain security warnings. Never use a runtime from a downloaded project folder.

1. Choose **Files → Original**. F6 focuses the exact record. Find the missed request on stream left with ID 1. The synthetic response is 213 ms against a 150 ms deadline.
2. Preparation is 143 ms above allocation. Other intervals offset 80 ms. The nested IPC interval is already included. The marks cannot identify CPU demand or a scheduling cause.
3. Choose **Use as baseline → Revision**. Check equivalence before **Review change**. Inspect both recovered and newly late jobs. **Keep selection** retains only text in this process.
4. Choose **Build contract** for an example C declaration or **Full studio** for legacy fixtures and hypothetical checks. Use only synthetic data in this local browser companion. `out/studio.html` can also be opened directly after building.

## Build for QNX

The target sources use QNX SDP 8.0.6 with qcc for QNX 8.0 x86_64. The development configuration uses a VirtualBox guest. A hardware or QEMU result is unverified. Start with the [codelab](docs/CODELAB.md) for entitlement, target preparation, file transfer, paired streaming, corrections and controls. Set `QNX_SDP` to your existing licensed installation if it is outside the default qnx800 folder under your profile.

```powershell
.\tools\application.cmd
.\tools\check-contract.cmd
.\tools\target.cmd
.\tools\recorder.cmd
```

The first command builds the reusable recorder and feed archives and links three example programs. The second compiles the real integration fragment. The last two build the legacy laboratory and recorder self-test. Transfer only permitted original executables by an authorized private route. In a new protected guest directory check digests before making anything executable. Example commands for an already verified target follow. Check each status immediately and use unique filenames.

```sh
umask 077
chmod 700 audio-index
./audio-index test > fixture.json
./audio-index v1 before01 > old01.json
./audio-index v2 after01 > new01.json
```

The v1 client delays a preparation window. Compare only complete, successful trials in an approved local investigation. Never infer completion from a file alone. See [native evidence map](docs/NATIVE.md). For the separate, optional live pipeline read [the connection guide](docs/LIVE.md). No exposure to other networks, security exceptions or private key transfers. Use no real information in browser screenshots or hosted CI.

## Run the checks

```powershell
node --test tests/*.test.js
python -I tests/oracle.py
python -I tests/application_reference.py
python -I tests/selection_reference.py
python -I tests/evidence.py
python -I tests/lesson.py
python -I tests/documentation.py
python -I tests/distribution.py
python -I tests/access.py
python -I tools/review.py
node -e "require('fs').writeFileSync('out/stress.json',require('./tests/full')())"
$p = Start-Process -Wait -PassThru -WindowStyle Hidden -FilePath .\out\LiveQA.exe -ArgumentList '--qa'
$p.ExitCode
python tools/qa.py
python tools/qa.py --edge
python tools/qa.py --display --contrast
```

Run from a Git checkout for `tools/review.py`. The browser exercises use temporary profiles, Chrome or Edge, and import the local build helper. Full host tests require Windows PowerShell for ephemeral cryptographic identities and a graphical desktop. Keep `RTS_LOOPBACK` absent for the default in-process TLS checks. Optional localhost tests and long studies are separate. [Assurance and dependencies](docs/ASSURANCE.md) explains limits. [Formats](docs/APPLICATION-FORMAT.md), [calculations](docs/CALCULATIONS.md), [CLI](docs/CLI.md), [integration](docs/INTEGRATION.md) and [architecture](docs/ARCHITECTURE.md) cover the implementation.

## Known limits

A Windows localhost positive control failed with a substituted certificate. Trust checks remain mandatory. The mixed synthetic stress test has produced active-heap growth warnings. A historical Windows UI delay remains unexplained. Physical high-DPI behavior and a full human screen-reader walkthrough require verification. No clean second Windows machine or universal interoperability is claimed. Sessions are bounded and process-local. A trusted producer can mislabel data. The tool cannot determine scheduling causes, certify response times, capture a kernel trace or merge unrelated clocks.
