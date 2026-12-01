# Two-device E2E acceptance runbook

This is the manual acceptance procedure for the replacement Android + Windows
cluster. It exercises **both** role directions on one LAN: Windows master with
an Android worker (QR), then Android master with a Windows worker (OTP). The
Beyonce rule applies: if you did not capture the evidence file, that step was
not proven.

## Honest status on the implementation host

The implementation host has JDK 17 and Android SDK 36, so a debug APK was
built, but it has **no .NET SDK / MSBuild / Visual Studio 2026 / Windows App
SDK**, no attached real device, and no viable emulator. No MSIX was produced and
no two real devices were paired. This runbook is the procedure for a provisioned
host; the evidence collector currently reports all six captures as missing
here. Run `pnpm verify:e2e-manual -- --dry-run` to see that report. Do not mark
the Phase 4 checkboxes complete from a dry run.

Master-side generation is now wired: `MasterPairingPanel` in both apps' master
screens calls `createMasterPairing` and shows a one-time QR/OTP display value;
`packages/engine-client/src/masterPairing.test.ts` proves those values are
accepted by the worker parsers. Redemption is now a tested pure handler:
`handleMasterJoin` in `packages/engine-client/src/masterJoin.ts` validates the
heartbeat, rejects a duplicate device before redeeming, calls
`consumePairingSession`, and registers the worker atomically (`masterJoin.test.ts`,
10 tests). `createMasterJoinEndpoint` in `masterJoinEndpoint.ts` wraps that pure
handler in a state-owning seam (4 more tests, including a master-OTP →
desktop-parser → endpoint interop case); it commits state only on success and
does no IO. The wire seams now exist in `lanJoin.ts`: `createLanJoinHandler`
maps a body to a status/body, and `createFetchJoinTransport` posts to the
master's `/join` path. Seven tests in `lanJoin.test.ts` cover a real loopback
HTTP round trip, including a master OTP parsed by the desktop worker and
redeemed over the wire. Both apps' `App.tsx` now expose the master and worker
screens through explicitly labelled local demo adapters, so the UI is reachable
without a device; those adapters are not a runtime, a LAN listener, a real chunk
source, a keystore bridge, or device evidence. One gap remains: neither RN app
mounts a platform listener for `createLanJoinHandler`, so pairing still cannot
succeed with real devices. The master QR is now a rendered, scannable grid with
the raw JSON kept as a selectable fallback; it is not a camera/scan proof.
Directions A and B below are therefore the *target* procedure for a provisioned
host: mount a listener on the handler and replace the local adapters with real
implementations before executing them.

## Evidence location and rules

Every local artifact goes under `D:` only. The default root is:

```text
D:\ai-upcycler-target\evidence
```

Override it with `--root D:\some\other\folder` or the
`AI_UPCYCLER_EVIDENCE_ROOT` environment variable. A root outside `D:` is
rejected and no filesystem probe is attempted.

No real provider key, bearer token, PIN, or CA key may appear in a screenshot,
log, fixture, or report. For the image step use the labelled **synthetic test
mode** unless you are entering a real key directly into the OS keystore on the
provisioned device.

## Prerequisites

1. `pnpm verify:env` — `nativeSmoke: ready` and `evidenceRoot: ok` are required.
   `node: ok` alone does **not** mean the native builds are available.
2. Build and install both apps:
   - Android debug APK on the phone.
   - Windows MSIX on the desktop.
3. Put both devices on the same LAN segment. Pairing is **LAN-only**; do not
   expose either listener through a proxy, tunnel, or firewall rule.
4. Start the master **first**. The worker pairing surface only appears while a
   master is active.
5. Have one master-owned multimodal GGUF available (the default is the Gemma 3
   4B Q4 vision model from ADR-0001). Only the master owns the file; workers
   receive layer assignments, not the whole model or the whole job.

## Direction A — Windows master, Android worker (QR)

1. On Windows, start the app and choose **Master**.
2. On the master screen, press **Mobile QR payload** and show the rendered QR
   to the phone (the raw payload below it is a copy/paste fallback only). It is
   displayed once; generating another QR revokes the previous unconsumed QR
   session. Do not screenshot this step.
3. On Android, choose **Worker**, scan the QR, and confirm the device appears in
   the Windows master's device list with role `worker`.
4. Capture `01-qr-pairing.png` showing the master's paired-device list, **not**
   the raw code. Stored state holds only a session id and token hash; never
   record the raw pairing token in a log, fixture, or report.

## Direction B — Android master, Windows worker (OTP)

1. On Android, switch the role to **Master** (role reversal must start from
   either device).
2. On Android, press **Desktop one-time code** on the master screen and read the
   generated value directly to the Windows worker. Show it only on the device
   screen; do not screenshot or log it.
3. On Windows, choose **Worker**, enter the OTP, and confirm the Android
   master's device list shows the Windows device with role `worker`.
4. Capture `02-otp-pairing.png` showing the paired device list, **not** the raw
   code. The code is displayed once and must never be stored or logged.

## Model load and split plan

1. As master, load the GGUF with an explicit `masterDeviceId` (the planner
   requires it; there is no implicit master).
2. Capture `03-split-plan.png` showing the layer ranges and byte counts
   assigned to each device. This is the proof that work is divided **by model
   layer**, not dispatched as whole jobs.

## Chat / vision stream

1. Send a prompt on the master chat screen.
2. Watch tokens arrive incrementally; the reply must not appear all at once
   after the source finishes.
3. Capture `04-chat-stream.png` with the contributor badges showing which
   devices supplied layers.
4. Repeat with an image input to cover the vision path.

## Cloud image

1. On the master, open the image screen.
2. Either enable the labelled synthetic **test mode** (no credential needed) or
   enter a real key directly into the OS keystore — never into a file, env var,
   or chat message.
3. Submit a prompt, select a size, and confirm the image preview appears with
   the model caption.
4. Capture `05-cloud-image.png`. Verify no key text appears in the UI or in any
   log produced by the run.

## Unpair / revoke

1. From the master device list, unpair the worker.
2. Confirm the worker can no longer contribute: a new prompt's split plan has
   no entry for the removed device.
3. Capture `06-unpair-revoke.png` showing the empty/updated device list.

## Collect and check the evidence

Save the six captures into the evidence root with exactly these names:

| Evidence | File |
|---|---|
| QR pairing | `01-qr-pairing.png` |
| OTP pairing | `02-otp-pairing.png` |
| Split plan | `03-split-plan.png` |
| Chat stream | `04-chat-stream.png` |
| Cloud image | `05-cloud-image.png` |
| Unpair / revoke | `06-unpair-revoke.png` |

Then run:

```powershell
pnpm verify:e2e-manual -- --dry-run   # preview: reports missing files, never fails
pnpm verify:e2e-manual                # gate: exits 1 if any file is missing or root is off D:
```

On this implementation host the dry run reports:

```text
Two-device E2E evidence — DRY RUN
Evidence root: D:\ai-upcycler-target\evidence
INVALID: ...        (only when the root is off D:)
- [ ] qr: ... — D:\ai-upcycler-target\evidence\01-qr-pairing.png
...
MISSING EVIDENCE (6): qr, otp, split-plan, chat-stream, cloud-image, unpair
Full runbook: docs/runbooks/two-device-e2e.md
```

## Gate semantics

- `--dry-run` is a **preview**, not a gate: it always exits 0 and still names
  every missing id and full path.
- A normal run exits 1 when any capture is missing or the root is not on `D:`.
- `verify:env` reports `evidenceRoot: ok|missing` but keeps its existing exit
  behaviour (it exits on Node version only); `nativeSmoke: ready` is the signal
  that the manual procedure can actually be performed.

## Related

- `docs/adr/0001-v1-replacement-cluster-decisions.md` — role and provider decisions.
- `docs/adr/0003-cloud-image-provider.md` — keystore-only image credential boundary.
- `tasks/todo.md` — Phase 4 checkpoints.
