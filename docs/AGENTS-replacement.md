# Replacement cluster app — user guide and evidence status

Status: 2026-11-29. This is the guide for the **replacement** Android phone +
Windows laptop cluster app. It is not the legacy Tauri guide: for the legacy
host-only agent endpoint, keep using [`AGENTS.md`](./AGENTS.md). The legacy app
is retained as a reference baseline until the replacement reaches parity; see
the deprecation boundary below.

The replacement app is **not** launch-ready. Its shared logic is implemented
and tested device-free. A debug APK was produced on the implementation host
(`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`, 111.88 MB),
but no MSIX was produced, no two real devices were paired, and no real provider
credential was used. The authoritative acceptance procedure is the
[two-device E2E runbook](./runbooks/two-device-e2e.md).

## What the app is for

One device is a **master** and the others are **workers**. The master is started
first and owns the GGUF model. Workers do not receive whole jobs: the master
splits the model by **layer ranges** and each worker holds and executes only
the layers assigned to it. Chat and vision inference run locally across the
cluster. Image generation is **cloud-only from the master**; local diffusion
sharding is out of scope for v1.

Any device can take either role. The role-reversal demo runs the same cluster
in both directions: Windows master with an Android worker, then Android master
with a Windows worker.

## Roles and pairing

The intended flow (not yet executable on a device) is:

1. Start the master first. Choose **Master** on that device.
2. A phone joins by scanning a **QR code** shown on the master. Pairing is
   **same-LAN only**.
3. A Windows desktop joins by entering a **unique one-time code (OTP)** shown
   on the master, also on the same LAN.
4. The master's device list shows each paired worker with its name, RAM
   estimate, and bandwidth estimate.
5. Unpairing revokes that worker's session; a raw QR/OTP value is displayed
   once and is never stored, logged, or returned in an error.

**Implementation boundary:** the worker side is wired (QR/OTP parsers, join
calls, worker screens), and master-side generation/display is now wired too:
`MasterPairingPanel` calls `createMasterPairing` in both apps' `MasterScreen`.
That helper validates a LAN-only endpoint, creates a hash-only session, and
returns a one-time QR (`schema: 1`) or OTP (`schema: 2`) display value. The raw
token appears only in that display value; cluster state receives only the
`PairingRecord`, and generating a new code revokes the previous live code of
the same kind. The authoritative master-side redemption is now the pure
`handleMasterJoin` function in `packages/engine-client/src/masterJoin.ts`: it
validates the worker heartbeat, rejects a duplicate device before redeeming,
then calls `consumePairingSession` and registers the worker in one immutable
state transition. All failure codes and messages are token-free. A stateful
seam, `createMasterJoinEndpoint` in `masterJoinEndpoint.ts`, owns the cluster
state and commits it only when `handleMasterJoin` succeeds; it performs no IO
and opens no socket. `lanJoin.ts` adds the two wire seams: `createLanJoinHandler`
maps an HTTP body to a status/body without touching a socket, and
`createFetchJoinTransport` POSTs a pairing code to the master's `/join` path
with fixed, token-free errors. `lanJoin.test.ts` proves the full round trip over
a real loopback HTTP server (7 tests, including a master OTP payload parsed by
the desktop worker and redeemed over the wire). No platform listener is mounted
in either RN app yet. The displayed QR is now a rendered, scannable module grid
with a four-module quiet zone (`packages/ui/src/QrCodeView.tsx`); the raw JSON
stays selectable as a fallback.
Neither pairing surface is an internet listener. Do not publish it through a
proxy, tunnel, or firewall rule.

## Model split and inference

- Only the master owns the GGUF file. The master's model catalog selects a
  model and loads it with an explicit master device id.
- `packages/layer-planner` computes a plan of layer ranges and byte counts
  from each device's RAM and bandwidth. The master shows that plan before
  inference; the UI shows which devices contributed to a reply.
- Chat and vision requests stream tokens incrementally. Every inbound chunk
  is validated by `packages/protocol` before it reaches UI state.
- `packages/native-engine` is the boundary to the native llama.cpp-compatible
  runtime. ADR-0002 records the decision to wrap the existing tested Rust core
  rather than rewrite it. The Kotlin JNI and C++ bridges are compile-unverified
  skeletons on this host.

## Cloud images on the master

- The image screen accepts a prompt and a provider-exposed size, then shows a
  data-URI preview and a model caption.
- The provider key lives **only in the OS keystore** behind an injected
  bridge. UI and API state receive a presence flag, never the key. Missing-key
  and provider failures are shown as fixed messages; thrown exception text and
  vendor payload fields are discarded so a key cannot leak into UI state.
- OpenAI Images is the v1 provider (ADR-0003). Use the labelled **synthetic
  test mode** when no credential is available. Never place a real key in a
  file, environment variable, chat message, screenshot, or test fixture.
- Local image diffusion sharding is not implemented in v1.

## Repository layout

| Path | Role |
|---|---|
| `apps/mobile/` | React Native Android app (master/worker screens) |
| `apps/desktop/` | React Native Windows app (master/worker screens) |
| `packages/protocol/` | Validated roles, pairing, worker, and generation schemas |
| `packages/engine-client/` | Device state, role plans, model catalog, pairing sessions, generation |
| `packages/layer-planner/` | RAM/bandwidth layer placement math |
| `packages/cloud-images/` | Provider adapter and keystore boundary |
| `packages/native-engine/` | Native engine boundary, mock, and bridge skeletons |
| `packages/ui/` | Shared screens and pure UI state |
| `docs/runbooks/two-device-e2e.md` | Manual acceptance procedure and evidence list |

The screens in both apps are now reachable from `App.tsx`: role selection
exposes Master (pairing, models, chat, images) and Worker (pairing, chat) tabs.
They are driven by explicitly labelled **local demo adapters** — a no-op
runtime, an in-memory store, a fetch join transport, protocol-valid demo chunks
and a key-free placeholder image. There is no platform listener, real chunk
source, or keystore bridge on this host, and none of this is device evidence.
The QR is rendered on screen but still needs a scan to be device evidence.
`MasterScreen` generates and displays master QR/OTP payloads
alongside the device list; `PairingScreen` remains a **worker-side** join form.
Treat the shared packages as the tested boundary and the wired screens as a
reachable UI shell only. `fullClusterFlow.test.ts` exercises both role
directions (QR→mobile and OTP→desktop) over a loopback join with role reversal
and unpair revoke; it is wiring evidence, not device or LAN evidence.
`layerShardFlow.test.ts` drives the real planner and catalog across two mock
worker runtimes: it asserts disjoint half-open layer ranges, per-worker
placement of only its own layers, incremental delivery of a token from each
device, contributor badges, and unload on both. Those are contract checks, not
real GGUF inference. The mobile app has its own Jest runner: the preset's
`transformIgnorePatterns` is overridden for pnpm's nested layout so its ESM
setup file is transformed, and the mobile tests use global `describe`/`expect`/
`it` so they run under both Jest and the root Vitest config.

## Commands

The spec writes these as `npm run …`; this repository uses pnpm:

```powershell
pnpm typecheck                          # TypeScript across the workspace
pnpm lint                               # ESLint
pnpm test                               # Vitest shared logic
pnpm build                              # legacy Vite bundle + workspace typechecks
node --test scripts/verify-e2e-manual.test.mjs   # evidence checker unit tests
pnpm verify:e2e-manual -- --dry-run     # preview missing evidence (never a gate)
pnpm verify:e2e-manual                  # gate: fails while evidence is missing
pnpm verify:env                         # toolchain + evidence-root report
```

`pnpm build` does **not** build the native apps. `pnpm android` and
`pnpm windows` require the Android SDK/JDK 17 and the Windows MSBuild/.NET/
Windows App SDK toolchain; both are blocked on the implementation host.
All local artifacts, screenshots, logs, and caches stay under `D:`; the default
evidence root is `D:\ai-upcycler-target\evidence`.

## Success criteria — evidence matrix

The accepted spec defines ten completion criteria. "Code-level evidence" means
a device-free test or a source file on this branch; it is **not** proof that a
criterion is met on real hardware. The spec's own boundary says: never claim
parity without the full role-reversal evidence.

| # | Spec criterion | Code-level evidence on this branch | Authoritative device evidence | Status |
|---|---|---|---|---|
| 1 | Windows laptop starts as master and shows a QR for mobile pairing | `packages/engine-client/src/masterPairing.test.ts` (LAN-only QR payload accepted by `parseScannedQr`), `packages/ui/src/MasterPairingPanel.tsx`, `packages/ui/src/QrCodeView.tsx` and its RN render test, `apps/desktop/src/screens/MasterScreen.tsx`; raw JSON stays selectable as fallback. | `01-qr-pairing.png` | **Blocked** — no MSIX or screenshot; a rendered QR alone is not device evidence |
| 2 | Android scans QR and appears with name, RAM and bandwidth estimates | `packages/engine-client/src/deviceState.test.ts`, `apps/mobile/src/worker/WorkerJoin.test.ts`, `packages/ui/src/DeviceList.tsx` | `01-qr-pairing.png` | **Blocked** — debug APK exists but no device is attached and no platform QR camera/listener is mounted; no screenshot |
| 3 | Windows desktop worker pairs by unique OTP shown on master | `packages/engine-client/src/masterPairing.test.ts` (OTP payload accepted by `parseOtpPayload`), `packages/ui/src/MasterPairingPanel.tsx`, `apps/mobile/src/screens/MasterScreen.tsx`; redemption is the pure `handleMasterJoin` in `masterJoin.test.ts`, wired to the state-owning `createMasterJoinEndpoint` in `masterJoinEndpoint.test.ts` (master OTP payload → desktop parser → endpoint redemption interop). | `02-otp-pairing.png` | **Blocked** — no platform join listener mounted, no MSIX, no screenshot |
| 4 | Master loads a GGUF it owns and shows a split plan | `packages/layer-planner/src/plan.test.ts`, `packages/engine-client/src/modelCatalog.test.ts`, `apps/*/src/screens/ModelsScreen.tsx` | `03-split-plan.png` | **Blocked** — no native build, no real GGUF load |
| 5 | Chat/vision streams tokens and UI shows contributors | `packages/engine-client/src/generation.test.ts`, `packages/ui/src/ChatScreen.tsx`, `apps/*/src/screens/ChatScreen.tsx` | `04-chat-stream.png` | **Blocked** — local demo chunks only; no real chunk source or device stream |
| 6 | Master generates one image through a configured cloud provider | `packages/cloud-images/src/provider.test.ts`, `secretStore.test.ts`, `packages/ui/src/imagesState.test.ts` | `05-cloud-image.png` | **Blocked** — key-free local placeholder only; no real key/keystore bridge |
| 7 | Role reversal: Android master, Windows worker by OTP, same chat succeeds | Role plans in `deviceState.test.ts`; Android master OTP display in `apps/mobile/src/screens/MasterScreen.tsx` + `masterPairing.test.ts`; redemption in `masterJoin.test.ts` and `masterJoinEndpoint.test.ts`; Windows worker join in `PairingScreen.tsx` | `02-otp-pairing.png` + `04-chat-stream.png` | **Blocked** — no two-device run, no platform join listener mounted; debug APK exists but no MSIX |
| 8 | Unpair/revoke removes a worker and invalidates its token | `packages/engine-client/src/pairingSession.ts` (`revokeSession`, `consumePairingSession` replay rejection) and its test, `masterJoin.test.ts` (replay from a different device id), `deviceState.test.ts` | `06-unpair-revoke.png` | **Blocked** — no device, no screenshot |
| 9 | Typecheck, lint, test and build pass | Host gates: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` all exit 0; `pnpm test` = 30 files / 266 tests; `pnpm --filter @ai-upcycler/mobile exec jest --runInBand` = 9 suites / 61 tests; `assembleDebug` succeeds with JDK 17 + SDK 36, and an explicit Metro Android bundle succeeds with `buildQrMatrix` and the QR renderer present in the bundle (the debug APK itself is unchanged because RN debug variants skip JS bundling) | CI run on a provisioned host; RN app builds | **Partial** — host gates, RN Jest, Android debug build and Metro Android bundle pass; MSIX build still blocked (non-admin host, VS 2022 v143 vs required v145, no MSBuild/.NET SDK) |
| 10 | Two-device E2E evidence under `D:` with screenshots/logs | `scripts/e2e-evidence.mjs`, `scripts/verify-e2e-manual.test.mjs` (7/7), dry run lists all six captures | Six PNGs in `D:\ai-upcycler-target\evidence` | **Blocked** — normal gate exits 1 with 6 missing |

Conclusion: **v1 is not complete and parity is not claimed.** Every criterion
has an evidence row, but criteria 1–8 and 10 still need a real two-device run,
and criterion 9 still needs an MSIX build on a provisioned host (the Android
debug APK now builds).

## Deprecation boundary

- `docs/architecture.md`, `docs/api.md`, and `docs/launch-readiness.md`
  describe the **legacy Tauri app** and carry explicit replacement notes. They
  are reference documentation, not the replacement's contract.
- `docs/AGENTS.md` remains the legacy host-only agent guide and is unchanged.
- No file under `src/` or `src-tauri/` was changed by the replacement tasks.
  The command `git diff --stat acf777f..HEAD -- src src-tauri docs/AGENTS.md
  docs/architecture.md docs/api.md docs/launch-readiness.md` produced no output.
  Earlier commits on this branch did modify the legacy app (PR 132 work);
  those predate the replacement spec and are outside this change set.
- The legacy app will not be deleted or rewritten until the replacement passes
  the full role-reversal evidence in the runbook.

## Related records

- Spec: `docs/superpowers/specs/2026-11-28-replacement-cluster-app.md`
- Implementation plan: `tasks/plan.md`, `tasks/todo.md`
- ADR-0001 (v1 decisions), ADR-0002 (native engine), ADR-0003 (image provider)
- Manual acceptance: `docs/runbooks/two-device-e2e.md`
