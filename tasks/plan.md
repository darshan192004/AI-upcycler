# Implementation Plan: Replacement Cross-Device Cluster App

## Overview

Build a new React Native Android + React Native Windows app that replaces the
current Tauri dashboard. The app makes any device a master or worker, pairs
mobile workers by QR and desktop workers by OTP on the same LAN, shards GGUF
chat/vision model layers across paired devices, and generates images through a
cloud provider from the master. Legacy Tauri code remains untouched until the
replacement reaches parity.

## Architecture Decisions

- New workspace under `apps/` and `packages/`; no Tauri/Electron shell in v1.
- Shared TypeScript protocol is the single source of truth for roles, pairing,
  worker state, model placement, and generation events.
- Master owns the GGUF model and tokenizer/planner; workers hold and execute
  assigned layers.
- Pairing is LAN-only. Mobile workers scan a QR shown by the master; desktop
  workers enter a unique OTP shown by the master. Sessions are short-lived and
  tokens are revocable.
- Prefer wrapping/reusing the existing Rust core engine behind
  `packages/native-engine`; do not rewrite proven distributed inference unless
  Task 9 proves reuse impossible.
- Cloud image generation is a master-side adapter with OS keystore secret
  storage. Local diffusion sharding is out of scope.
- Work is sliced vertically: pairing/control plane first, then chat sharding,
  then cloud images, then role-reversal evidence.

## Task List

### Phase 0: Decisions and Foundation

- [x] Task 1: Resolve v1 decisions and record ADR
- [x] Task 2: Scaffold new workspace and verification scripts
- [x] Task 3: Define shared protocol schemas
- [x] Task 4: Build and test layer-planner logic

### Checkpoint: Foundation
- [x] Spec still matches confirmed intent
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass; RN Jest also passes
- [ ] Human reviews foundation before pairing work

Task boxes mean the device-free implementation is complete on this host; see
`tasks/todo.md` for per-task host limitations. Checkpoints that need real
devices, native builds, or human review stay open even when their tasks are done.

### Phase 1: Pairing and Control Plane

- [x] Task 5: Master pairing session service
- [x] Task 6: Android QR pairing flow
- [x] Task 7: Windows OTP pairing flow
- [x] Task 8: Device list, role switch, unpair, revoke

### Checkpoint: Pairing
- [ ] QR mobile pairing works on LAN
- [ ] OTP desktop pairing works on LAN
- [ ] Revoked tokens stop worker access
- [ ] Human reviews pairing UX before engine work

### Phase 2: Chat Layer Sharding

- [x] Task 9: Native engine boundary feasibility spike and mock
- [x] Task 10: Master model catalog and load flow
- [x] Task 11: Android worker runtime
- [x] Task 12: Windows worker runtime
- [x] Task 13: Master chat UI, streaming, split summary

### Checkpoint: Chat Sharding
- [ ] Windows master + Android worker streams a GGUF chat reply
- [ ] Split plan and contributing devices are visible
- [ ] Role reversal can begin from either device
- [ ] Human reviews real-device evidence before cloud image work

### Phase 3: Cloud Images

- [x] Task 14: Cloud image provider adapter and secret storage
- [x] Task 15: Image generation UI

### Checkpoint: Cloud Images
- [ ] Master performs one cloud image generation (no real provider key or build here)
- [x] No provider secret appears in logs, UI, or tests (0 real-looking credentials in the branch diff; 0 hits in replacement paths)
- [ ] Human reviews image flow before final verification

### Phase 4: Parity and Evidence

- [x] Task 16: Two-device E2E runbook and evidence collector
- [x] Task 17: Final docs, deprecation boundary, verification

### Checkpoint: Complete
- [ ] Full role-reversal demo passes (debug APK exists; no MSIX or two-device run)
- [ ] All success criteria in the spec are met (six evidence captures missing)
- [x] Ready for PR/review — PR #133 was merged into `main` after explicit user approval; real-device parity remains unverified

## Current Status (post-Task 17 follow-ups)

All 17 tasks are implemented device-free. Follow-ups after Task 17 on
`sdd/cloud-provider-bridge-d`: `82f82d2` master QR/OTP generation and display,
`48eed5e` `handleMasterJoin`, `c9984ec` `createMasterJoinEndpoint`, `3edde36`
`lanJoin` wire seams, `0b915bb`/`11c965b`/`e739ef0` screen wiring with labelled
local adapters, `e5c0a42` docs refresh, `0d5bce7` both-role-direction flow test,
`b8f912d` layer-sharding flow test, `a957915` RN Jest under pnpm, and
`5693749`/`12f3a92`/`7d3edd1` a rendered, scannable master QR grid with the raw
JSON kept as a selectable fallback.

Fresh host gates: typecheck 0, lint 0, Vitest 30 files / 266 tests, build 0, RN
Jest 9 suites / 61 tests, evidence checker 7/7, dry-run 0 with six missing
captures, normal evidence gate 1 as expected, `pnpm verify:env` 0 with
`nativeSmoke: blocked`. Build follow-up `7fb548a` unblocked the Android debug
build (Gradle plugin + codegen, foojay resolver 1.0.0, unused NDK declaration
removed) and produced
`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` (111.88 MB,
SHA-256 `F07BB6E7C30D8D47E776F84E314B7361BDDC9D083EC4D055921BE1CDE17C836C`).
Because RN debug variants skip JS bundling, that APK hash is unchanged; a
separate Metro Android bundle succeeded, and the bundle contains
`buildQrMatrix` plus the QR renderer. No MSIX can be built here: the host is non-admin, has only VS 2022 (v143) while
the RNW project requires v145, and has no MSBuild/.NET SDK. No physical device
or emulator image is attached, and the app still uses labelled placeholder
adapters, so live pairing remains unverified. Legacy Tauri paths are unchanged.
After explicit user approval, PR #133 was merged into `origin/main` as merge
commit `9795227051093065599dfedbcd9ff17130b03ef8` at
`2026-12-01T16:43:23Z`. Conflict-resolution commit `952d21a` reconciled Axum 0.8
route syntax, sha2 0.11 compatibility, dependency bumps, and regenerated
lockfiles; follow-up `e69d304` removed redundant pnpm `version` inputs from CI
and release workflows so `pnpm/action-setup@v6` uses the canonical
`packageManager` field. All GitHub checks then passed, including frontend,
core, worker, model I/O, desktop shell, Android debug APK, and AI PR review.

The merge does **not** claim real-device parity: the six role-reversal evidence
captures are still missing, no physical device or emulator is attached, MSIX
packaging remains blocked, and the app still uses labelled local adapters.
Legacy `src/`, `src-tauri/`, and `docs/AGENTS.md` remain untouched.

### Android LAN listener follow-up (2026-12-03, uncommitted)

A physical phone (Redmi Note 9 Pro Max, Android 12) is now attached over
wireless ADB. Uncommitted work on the existing branch adds the first real
platform join listener, without changing the legacy tree:

- `apps/mobile/.../LanJoinModule.kt` binds `0.0.0.0:1420`, accepts only
  `POST /join` with a 64 KB body cap, and forwards each body to JS. Native code
  never logs or returns the request body; `GET` or any other path returns a
  native `404 not_found`.
- The bridge is a pull-based `next()` long-poll, not `NativeEventEmitter`.
  Emitting `LanJoinRequest` was a silent no-op under this RN 0.85 bridgeless
  (New Architecture) runtime, so requests stalled until the 15 s timeout.
- `createLiveMasterJoinEndpoint` reads the app's current cluster state on each
  join, so a code generated after startup is still redeemable; failures never
  commit state.
- `apps/mobile/metro.config.js` resolves pnpm's nested modules
  (`watchFolders`, `nodeModulesPaths`, `extraNodeModules` for
  `@babel/runtime`), and the dark-mode title/surface colors are pinned
  explicitly so the UI is readable with system night mode on.
- A fast role toggle can call `start()` before the previous `stop()` crosses
  the bridge. The JS bridge now treats a native `already_running` rejection as
  that race: it stops once and rebinds, while a genuine bind failure still
  surfaces as `bind_failed` (both paths unit-tested).

Real-device proof on the final build (APK SHA-256 `7FA95644…AEBA88`): with role
`Off` port 1420 is closed; tapping to `Master` binds it and the UI shows
`Master endpoint: http://192.168.1.9:1420`. Probes against that endpoint
returned `400 invalid_request` for `{}`, `401 unknown_session` for a
well-formed unknown session, `500 internal_error` for malformed JSON, and
native `404 not_found` for `GET /join` and `POST /`; no probe token was echoed.
Interim capture: `D:\ai-upcycler-target\evidence\interim-master-listener.png`
(not one of the six parity captures).

This is listener-seam evidence only. A `200` join still needs a live QR/OTP
session and a second device, the six parity captures are still missing, MSIX
and Windows remain blocked, and the app still uses labelled local adapters.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Native layer sharding is harder than expected | High | Task 9 spikes reuse of existing Rust core before UI work; fail fast with ADR |
| React Native Windows has platform gaps | High | Task 2 includes a Windows smoke build before feature work |
| LAN pairing can be replayed or spoofed | High | Short-lived QR/OTP sessions, hashed tokens, revoke on unpair |
| Heterogeneous devices make placement unstable | Medium | Start with RAM/bandwidth heuristic and benchmark before placement |
| Cloud provider secrets leak | High | OS keystore only; no secrets in logs/UI/tests |
| Replacing Tauri too early breaks known-good flows | Medium | Legacy app stays untouched until full parity evidence exists |
| Role reversal leaves stale worker state | Medium | Explicit state machine and unpair/revoke tests in protocol layer |

## Parallelization Opportunities

- After Task 3, Tasks 6 and 7 can be developed in parallel by different agents.
- After Task 9, Tasks 11 and 12 can be developed in parallel against the same
  native-engine contract.
- Task 14 can proceed in parallel with Phase 2 once the cloud provider choice is
  made in Task 1, but its UI should not merge until Task 13 is stable.

## Open Questions

- Resolved in Task 1: cloud image provider, Windows packaging, Android signing,
  native engine strategy, default model/vision model.
- Any answer that expands OS scope beyond Android + Windows requires spec change
  and human approval first.

## Device E2E findings (2026-12-12)

- Mobile (physical device, USB ADB): V2 shell renders and every tab/button was
  driven end-to-end. Two load-bearing fixes landed: (1) Metro singleton pinning
  for react/react-native (duplicate pnpm copies broke Fabric `RCTText` views;
  desktop config additionally maps bare `react-native` to the RNW entry and
  redirects `react-native/*` subpaths to RNW overrides, after which the
  Windows bundle builds); (2) pairing crypto must not assume WebCrypto —
  Hermes lacks `globalThis.crypto` entirely, so token generation/hash now fall
  back to a tested pure-TS SHA-256 + entropy mix, preferring native
  `SecureRandom` when the host registers it (Android does via
  `LanJoin.randomHex`).
- Telemetry is live on mobile via `LanJoin.getDeviceMetrics` (battery, memory,
  TrafficStats-derived RX rate, thermal-zone temperature when exposed,
  measured coordinator RTT). No fabricated gauges remain on mobile; desktop
  panels still show demo values until a Windows metrics bridge exists.
- Real LAN joins verified phone-as-master from the laptop (200 ×3, replay and
  bogus-session rejections correct, unpair revokes). Remaining product gaps:
  in-app chat/images still run labelled demo adapters, camera QR scan is not
  mounted on join panels (paste fallback works), and desktop native runtime
  needs a VS2026 v145 host (this machine: no dotnet/msbuild, non-admin,
  C: 8.5 GB free). See `tasks/todo.md` (2026-12-12 section) for the full
  evidence list and follow-ups.

## Desktop native + LanJoin update (2026-12-12)

- Update to the Device E2E findings above: the "desktop native runtime
  needs a VS2026 v145 host / blocked" gap is closed on this machine. The
  desktop app builds (direct MSBuild, Release x64) and launches via manual
  loose AppX registration; the wapproj MSIX path is still blocked on
  DesktopBridge components (see `tasks/todo.md`).
- Windows now has a native `LanJoin` listener mirroring Android semantics,
  and the desktop App wiring starts it in MASTER role with the real LAN
  endpoint threaded through the shell. Hardware-verified joins: 400/401
  negatives plus a valid QR join -> 200 with the worker shown in Topology.
  Two load-bearing details: byte-at-a-time header reads (WinRT
  `LoadAsync(n>1)` semantics on keep-open sockets) and join-handler state
  must be committed through the same ref the handler reads
  (`setClusterState`), or valid pairing sessions read as `unknown_session`.
- Desktop telemetry remains the only fabricated-data surface left
  (demo-labelled Tensor/Topology values); mobile is fully live. Next
  engineering step is a Windows `getDeviceMetrics` bridge with identical
  honest-rendering rules.

## Sweep completion (2026-12-12)

- The remaining-items sweep closed the desktop telemetry gap (live
  RAM/CPU via a Windows `getDeviceMetrics` bridge with the same
  null-not-fabricated rules as Android), re-proved schema-2 OTP pairing on
  the desktop master, wired real local image generation into both apps
  (txt2img transport with labelled placeholder fallback; tiny-sd15 CPU
  server proof, desktop in-app generation verified), and added camera QR
  capture to mobile (react-native-camera-kit overlay in PairingScreen;
  APK builds/installs/launches on the physical phone).
- MSIX wapproj packaging advanced (dotnet SDK resolution fixed via the
  `MSBuildSDKsPath` environment variable) but remains blocked on the
  `Microsoft.VCLibs.Desktop` SDK payload, which needs an elevated VS
  Installer modify — the one remaining item that needs the operator.
  Manual loose AppX registration is the deployment path until then.
- Gates: typecheck/lint pass; root 298 tests, mobile Jest 78, desktop
  Jest 1 — all green. See `tasks/todo.md` (Remaining-items sweep).

## Same-to-same parity round (2026-12-13)

- Desktop screens now match the Stitch references screen-by-screen: V2
  Tensor/Workbench/Topology (live traces, measured hero stats, plan-derived
  rack, dashed mesh, prompt-block workbench) and V1 Models / Inference &
  API / Settings / Activity Logs (new route), all on the shared token
  system. Fabricated design numbers were replaced with measured values or
  honest unassigned/empty states throughout.
- Icon strategy: exact Material Symbols geometry drawn with the shared
  edge-bar primitive (the `react-native-svg` Windows project cannot build
  Release|x64 under direct MSBuild; the clipboard npm package has the same
  limitation, solved with a small native Win32 clipboard method).
- MSIX packaging solved via the manual MakeAppx/SignTool route (no
  DesktopBridge workload): pack the loose layout, sign with a Publisher-
  matching dev cert (one-time machine TrustedPeople import), install and
  launch verified on hardware. Script:
  `apps/desktop/scripts/package-msix.ps1`. The wapproj path remains
  blocked on the missing SDK payload and is no longer on the critical
  path.
- Remaining operator item: phone-side tap-throughs need hands on the
  device (or the MIUI "USB debugging (Security settings)" toggle /
  scrcpy UHID — see `tasks/todo.md`).
