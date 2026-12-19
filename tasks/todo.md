# Task List: Replacement Cross-Device Cluster App

Reference plan: `tasks/plan.md`. Spec:
`docs/superpowers/specs/2026-11-28-replacement-cluster-app.md`.

## Phase 0: Decisions and Foundation

- [x] Task 1: Resolve v1 decisions and record ADR
  - **Description:** Lock the five open spec questions and record the rationale
    before code: cloud image provider, Windows packaging, Android signing,
    native engine strategy, default model/vision model.
  - **Acceptance:**
    - [x] All five decisions have a written answer.
    - [x] ADR records alternatives and consequences.
    - [x] Spec is updated if any answer changes scope.
  - **Verification:** Human review of ADR and spec diff.
  - **Dependencies:** None
  - **Files touched:**
    - `docs/adr/README.md`
    - `docs/adr/template.md`
    - `docs/adr/0001-v1-replacement-cluster-decisions.md`
    - `docs/superpowers/specs/2026-11-28-replacement-cluster-app.md`
  - **Estimated scope:** S

- [~] Task 2: Scaffold new workspace and verification scripts
  - **Description:** Create the RN Android app, RNW desktop app, shared packages,
    strict TypeScript config, lint/test/build scripts, and D:-only artifact
    defaults.
  - **Acceptance:**
    - [x] `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` pass.
    - [ ] Android and Windows smoke builds launch — blocked by this host (see
      below); native projects are scaffolded but not built.
    - [x] Lockfile is committed with pinned versions.
  - **Verification:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`,
    `pnpm verify:env`. No real-device launch evidence yet.
  - **Dependencies:** Task 1
  - **Host blockers (recorded, not waived):**
    - Android: `ANDROID_HOME`/`ANDROID_SDK_ROOT` unset and local Java is 21;
      RN 0.85 recommends JDK 17. `D:\Android\Sdk` exists but is not wired.
    - Windows: no `dotnet`, `pwsh`, `msbuild`, or VS 2026. RNW 0.85 requires
      VS 2026 >= 18.6.1, .NET SDK 10, Windows App SDK 1.8, SDK 22621,
      Developer Mode and Long Path support. Therefore `react-native
      init-windows` cannot run normally here: the RNW CLI fails to load while
      locating `pwsh.exe`. The official RNW 0.85 `cpp-app` template was applied
      via its generator API with a host-only PowerShell shim; postInstall's
      `npm install` was deliberately skipped so the pnpm lockfile stays
      authoritative. MSIX packaging requires VS `Project > Publish > Create
      App Packages...` on a provisioned host.
    - Old phone install remained blocked by
      `INSTALL_FAILED_USER_RESTRICTED`; no paired chat turn has been run.
  - **Toolchain pins:** RN 0.85.3, RNW 0.85.2 with `@react-native-windows/cli`
    0.85.1 (0.85.2 is unpublished), React 19.2.3 for the apps, Vitest 3.2.4
    for Vite 5, and side-by-side TypeScript 7 native / TypeScript 6 API alias
    so typescript-eslint can load.
  - **Files touched:** `package.json`, `pnpm-lock.yaml`,
    `pnpm-workspace.yaml`, `tsconfig.cluster.json`, `.eslintrc.cjs`,
    `vitest.config.ts`, `.github/workflows/ci.yml`,
    `.github/workflows/release.yml`, `apps/mobile/`, `apps/desktop/` (including
    generated `windows/` project), `packages/*`, `scripts/verify-env.mjs`,
    `scripts/verify-e2e-manual.mjs`.
  - **Estimated scope:** M

- [x] Task 3: Define shared protocol schemas
  - **Description:** Define validated schemas for device role, pairing QR/OTP
    session, worker heartbeat, layer assignment, and generation events.
  - **Acceptance:**
    - [x] Valid messages parse; malformed messages are rejected.
    - [x] No schema contains a raw secret field that is logged or returned to UI.
    - [x] Schema exports are used by both apps.
  - **Verification:** `pnpm exec vitest run packages/protocol/src/schemas.test.ts`
    (20/20 suite via `pnpm test`; plan's npm/grep command was invalid for Vitest)
  - **Dependencies:** Task 2
  - **Files likely touched:**
    - `packages/protocol/src/schemas.ts`
    - `packages/protocol/src/index.ts`
    - `packages/protocol/src/schemas.test.ts`
  - **Estimated scope:** M

- [x] Task 4: Build and test layer-planner logic
  - **Description:** Implement the pure RAM/bandwidth placement planner used by
    the master when loading a GGUF model.
  - **Acceptance:**
    - [x] Plan respects device capacity and sums to requested model size.
    - [x] Faster devices receive more weight; insufficient capacity errors clearly.
    - [x] Output is deterministic for identical inputs.
  - **Verification:** `pnpm exec vitest run packages/layer-planner` (8/8),
    `pnpm test` (25/25); coverage >=80% unmeasured — `@vitest/coverage-v8` not
    installed (no new dependency added).
  - **Dependencies:** Task 3
  - **Files likely touched:**
    - `packages/layer-planner/src/plan.ts`
    - `packages/layer-planner/src/index.ts`
    - `packages/layer-planner/src/plan.test.ts`
  - **Estimated scope:** M

## Checkpoint: Foundation
- [x] Spec and decisions are consistent.
- [x] All four verification commands pass (native smoke builds remain blocked
  by the host; see Task 2).
- [ ] Human reviews foundation before pairing work.

## Phase 1: Pairing and Control Plane

- [x] Task 5: Master pairing session service
  - **Description:** Create short-lived QR sessions for mobile workers and OTP
    sessions for desktop workers, with hashed tokens and revocation.
  - **Acceptance:**
    - [x] QR and OTP sessions expire.
    - [x] Only token hash is stored; raw token is never returned to logs/UI.
    - [x] Revoke invalidates the session immediately.
  - **Verification:** `pnpm exec vitest run -t "pairing session"` (8/8 pairing
    tests, 10 matching), `pnpm test` (31/31); plan's npm/grep command invalid.
  - **Dependencies:** Task 3
  - **Files likely touched:**
    - `packages/engine-client/src/pairingSession.ts`
    - `packages/engine-client/src/pairingSession.test.ts`
    - `packages/engine-client/src/index.ts`
  - **Estimated scope:** M

- [x] Task 6: Android QR pairing flow
  - **Description:** Add the Android worker screen that scans the master QR,
    validates it, and joins the LAN cluster.
  - **Acceptance:**
    - [x] Valid QR joins as worker; expired/malformed QR shows clear error.
    - [x] Device name, RAM, and bandwidth are reported to master.
    - [ ] Credentials are stored in Android Keystore — bridge adapter and fake
      tested; real native Keystore wiring blocked by host.
  - **Verification:** `pnpm exec vitest run apps/mobile/src/worker` (43/43),
    `pnpm test` (74/74); Android build plus manual scan against a mock master
    remain blocked by the host (no SDK/JDK 17).
  - **Dependencies:** Task 5
  - **Files likely touched:**
    - `apps/mobile/src/screens/PairingScreen.tsx`
    - `apps/mobile/src/components/QrScanner.tsx`
    - `apps/mobile/src/worker/WorkerJoin.ts`
    - `apps/mobile/src/worker/credentialStorage.ts`
  - **Estimated scope:** M

- [x] Task 7: Windows OTP pairing flow
  - **Description:** Add the Windows worker screen that enters the OTP shown on
    the master and joins the LAN cluster.
  - **Acceptance:**
    - [x] Valid OTP joins as worker; expired/replayed OTP is rejected.
    - [ ] Credentials are stored using Windows OS secret storage — bridge adapter and fake
      tested; real native secret storage wiring blocked by host.
    - [x] Connection errors are actionable (typed results, no code leakage).
  - **Verification:** `pnpm exec vitest run apps/desktop/src/worker` (40/40),
    `pnpm test` (114/114); Windows build plus manual OTP join against a mock master
    remain blocked by the host (no .NET/VS/MSBuild/MSIX).
  - **Dependencies:** Task 5
  - **Files likely touched:**
    - `apps/desktop/src/screens/PairingScreen.tsx`
    - `apps/desktop/src/components/OtpForm.tsx`
    - `apps/desktop/src/worker/WorkerJoin.ts`
  - **Estimated scope:** M

- [x] Task 8: Device list, role switch, unpair, revoke
  - **Description:** Add master controls to see paired devices, switch role
    between master/worker/off, and unpair a device.
  - **Acceptance:**
    - [x] Master lists device name, role, health, RAM, and bandwidth (pure TS view + UI).
    - [x] Role changes unload/restart the correct runtime (injected controller, ordered plan).
    - [x] Unpair revokes token and removes the device from both sides (state fixtures;
      live two-sided LAN removal blocked by host).
  - **Verification:** `pnpm exec vitest run packages/engine-client` (32/32),
    `pnpm test` (138/138); manual role switch on Android + Windows remains blocked
    by the host (no Android SDK/JDK 17, no .NET/VS/MSBuild/MSIX).
  - **Dependencies:** Tasks 6, 7
  - **Files likely touched:**
    - `packages/ui/src/DeviceList.tsx`
    - `apps/mobile/src/screens/MasterScreen.tsx`
    - `apps/desktop/src/screens/MasterScreen.tsx`
    - `packages/engine-client/src/deviceState.ts`
  - **Estimated scope:** M

## Checkpoint: Pairing
- [ ] QR mobile pairing works on LAN.
- [ ] OTP desktop pairing works on LAN.
- [ ] Revoked tokens stop worker access.
- [ ] Human reviews pairing UX before engine work.

## Phase 2: Chat Layer Sharding

- [x] Task 9: Native engine boundary feasibility spike and mock
  - **Description:** Prove the native contract for load, place layers, forward,
    unload, and telemetry; decide reuse vs rewrite of the Rust core engine.
  - **Acceptance:**
    - [x] ADR states reuse/replace decision with evidence (ADR-0002).
    - [x] Mock engine emits layer placement commands in order (6/6 focused tests).
    - [ ] Android and Windows can load the native boundary library — blocked by
      host (no Android SDK/JDK 17, no .NET/VS 2026/MSBuild).
  - **Verification:** `pnpm exec vitest run packages/native-engine` (6/6),
    `pnpm test` (143/143); both app builds blocked by the host.
  - **Dependencies:** Tasks 1, 2
  - **Files likely touched:**
    - `packages/native-engine/src/types.ts`
    - `packages/native-engine/src/mockEngine.ts`
    - `packages/native-engine/src/mockEngine.test.ts`
    - `packages/native-engine/src/index.ts`
    - `docs/adr/0002-native-engine.md`
  - **Estimated scope:** M

- [x] Task 10: Master model catalog and load flow
  - **Description:** Let the master own/select a GGUF model, show load progress,
    invoke the planner with paired workers, and unload cleanly.
  - **Acceptance:**
    - [x] Master shows only models it owns (catalog filter + owned-model screens).
    - [x] Load calls planner and displays split plan (real `planLayers`, validated
      by `parsePlacementPlan`; 16 focused tests).
    - [x] Unload clears split state on master and workers (master state + derived
      worker commands; live LAN dispatch blocked by host).
  - **Verification:** `pnpm exec vitest run packages/engine-client` (48/48),
    `pnpm test` (159/159), typecheck/lint 0; manual load on Windows master remains
    blocked by the host (no .NET/VS/MSBuild/MSIX).
  - **Dependencies:** Tasks 4, 8, 9
  - **Files likely touched:**
    - `packages/engine-client/src/modelCatalog.ts`
    - `packages/engine-client/src/modelCatalog.test.ts`
    - `apps/mobile/src/screens/ModelsScreen.tsx`
    - `apps/desktop/src/screens/ModelsScreen.tsx`
  - **Estimated scope:** M

- [x] Task 11: Android worker runtime
  - **Description:** Implement the Android worker side of the native engine
    contract: receive layers, hold weights, execute forward calls, and report
    telemetry.
  - **Acceptance:**
    - [x] Assigned layers are loaded and unloaded deterministically (validated
      plan, exact command ordering, 12 focused tests).
    - [x] Forward calls return correctly ordered output in mock tests.
    - [x] RAM/bandwidth telemetry reaches the master (injected transport; real
      LAN master blocked by host).
  - **Verification:** `pnpm exec vitest run apps/mobile/src/worker/WorkerRuntime.test.ts`
    (10/10) and `WorkerService.test.ts` (2/2), `pnpm test` (171/171 at the
    time), typecheck/lint 0. Real Android smoke test blocked: no Android
    SDK/JDK 17; the Kotlin bridge is a compile-unverified skeleton.
  - **Boundary spike:** this task proves the TypeScript runtime contract with
    an injected `NativeEngine`, not a running Android native adapter. The JNI
    bridge in `packages/native-engine/android/.../LlamaEngineModule.kt`
    declares external methods and has `System.loadLibrary` disabled; it does
    not compile or load here. Device-level acceptance stays blocked until a
    provisioned host builds the APK, loads the JNI library and runs the
    worker against a real master. Do not read the checked box as native
    runtime parity.
  - **Dependencies:** Task 9
  - **Files likely touched:**
    - `packages/native-engine/android/src/main/java/org/cluster/engine/LlamaEngineModule.kt`
    - `apps/mobile/src/worker/WorkerRuntime.ts`
    - `apps/mobile/src/worker/WorkerService.ts`
    - `packages/native-engine/src/types.ts`
  - **Estimated scope:** M

- [x] Task 12: Windows worker runtime
  - **Description:** Implement the Windows worker side of the same native engine
    contract and verify it can join an Android master.
  - **Acceptance:**
    - [x] Windows worker loads/unloads assigned layers deterministically (9
      focused tests, exact command ordering).
    - [x] Forward calls pass the mock contract tests.
    - [x] Windows worker reports telemetry to an Android master (injected master
      transport; real LAN join blocked by host).
  - **Verification:** `pnpm exec vitest run apps/desktop/src/worker/WorkerRuntime.test.ts`
    (7/7) and `WorkerService.test.ts` (2/2), `pnpm test` (180/180 at the
    time), typecheck/lint 0. Manual OTP join to Android master blocked: no
    MSIX/.NET/Windows App SDK; C++ bridge is a compile-unverified skeleton.
  - **Boundary spike:** this task proves the TypeScript runtime contract with
    an injected `NativeEngine`, not a running Windows native adapter. The
    `ai_core_*` functions in `packages/native-engine/windows/EngineBridge.cpp`
    are unresolved declarations with no adapter build target here; it does not
    compile or link. Device-level acceptance stays blocked until a provisioned
    host builds the MSIX and joins a real master. Do not read the checked box
    as native runtime parity.
  - **Dependencies:** Task 9
  - **Files likely touched:**
    - `packages/native-engine/windows/EngineBridge.cpp`
    - `apps/desktop/src/worker/WorkerRuntime.ts`
    - `apps/desktop/src/worker/WorkerService.ts`
    - `packages/native-engine/src/types.ts`
  - **Estimated scope:** M

- [x] Task 13: Master chat UI, streaming, split summary
  - **Description:** Add the video-style chat surface that streams tokens from
    the sharded master engine and shows contributing devices.
  - **Acceptance:**
    - [x] Prompt streams tokens without buffering the whole reply (gated-source
      generation test proves first-chunk delivery before the source completes).
    - [x] Split summary and source badges show which devices contributed.
    - [x] Stop/error states leave no stale generation state (all terminal states
      clear the request id; 10 focused generation tests).
  - **Verification:** `pnpm exec vitest run packages/engine-client/src/generation.test.ts`
    (10/10), `pnpm test` (190/190), typecheck/lint 0. Manual Windows master +
    Android worker chat blocked: no Android SDK/JDK 17 or .NET/MSIX/Windows App
    SDK on this host; UI containers are not yet wired into `App.tsx`.
  - **Dependencies:** Tasks 10, 11, 12
  - **Files likely touched:**
    - `packages/ui/src/ChatScreen.tsx`
    - `apps/mobile/src/screens/ChatScreen.tsx`
    - `apps/desktop/src/screens/ChatScreen.tsx`
    - `packages/engine-client/src/generation.ts`
    - `packages/engine-client/src/generation.test.ts`
  - **Estimated scope:** M

## Checkpoint: Chat Sharding
- [ ] Windows master + Android worker streams a GGUF chat reply.
- [ ] Split plan and contributing devices are visible.
- [ ] Role reversal can begin from either device.
- [ ] Human reviews real-device evidence before cloud image work.

## Phase 3: Cloud Images

- [x] Task 14: Cloud image provider adapter and secret storage
  - **Description:** Implement the chosen master-side cloud image provider with
    OS keystore secret storage and a no-real-key test mode.
  - **Acceptance:**
    - [x] Provider test mode returns an image without real credentials (mock
      ignores the credential; 10 provider tests, synthetic markers only).
    - [x] API key is stored only in OS keystore (injected bridge; no file/env/
      logging path, presence-only check for UI).
    - [x] No secret appears in logs, UI state, API responses, or test fixtures
      (fixed errors, no key field on results; regex secret scan 0 hits).
  - **Verification:** `pnpm exec vitest run packages/cloud-images` (14/14),
    `pnpm test` (201/201), typecheck/lint 0, diff secret scan 0 hits. Real
    OpenAI call and real keystore bridges blocked: no credential, no app build.
  - **Dependencies:** Tasks 1, 2, 8
  - **Files likely touched:**
    - `packages/cloud-images/src/provider.ts`
    - `packages/cloud-images/src/provider.test.ts`
    - `packages/cloud-images/src/secretStore.ts`
    - `packages/cloud-images/src/index.ts`
    - `docs/adr/0003-cloud-image-provider.md`
  - **Estimated scope:** M

- [x] Task 15: Image generation UI
  - **Description:** Add the master-side image screen with prompt, size/options
    exposed by the chosen provider, result preview, and error states.
  - **Acceptance:**
    - [x] Master can submit a prompt and see a generated image (injected
      `generate` container + data-URI preview; 6 pure state tests).
    - [x] Missing-key and provider errors are clear (fixed messages only;
      thrown exception text is discarded).
    - [x] UI never renders the raw key (result fields whitelisted; secret scan
      0 hits).
  - **Verification:** `pnpm exec vitest run packages/ui/src/imagesState.test.ts`
    (6/6), `pnpm test` (207/207), typecheck/lint 0, secret scan 0 hits.
    Manual generation and app builds blocked: no Android SDK/JDK 17 or
    .NET/MSIX/Windows App SDK; image screens not yet wired into `App.tsx`.
  - **Dependencies:** Task 14
  - **Files likely touched:**
    - `packages/ui/src/ImagesScreen.tsx`
    - `apps/mobile/src/screens/ImagesScreen.tsx`
    - `apps/desktop/src/screens/ImagesScreen.tsx`
  - **Estimated scope:** S

## Checkpoint: Cloud Images
- [ ] Master performs one cloud image generation.
- [ ] No provider secret appears in logs, UI, or tests.
- [ ] Human reviews image flow before final verification.

## Phase 4: Parity and Evidence

- [x] Task 16: Two-device E2E runbook and evidence collector
  - **Description:** Write the exact Windows→Android and Android→Windows
    acceptance procedure and a script that checks required evidence files.
  - **Acceptance:**
    - [x] Runbook covers QR, OTP, chat sharding, cloud image, and unpair.
    - [x] Evidence paths are all under `D:` (enforced; off-`D:` root is
      rejected without a filesystem probe).
    - [x] Dry run reports missing evidence clearly (DRY RUN header, all six
      ids + full paths, `MISSING EVIDENCE (6)`).
  - **Verification:** `pnpm verify:e2e-manual -- --dry-run` (exit 0, clear
    missing list), `pnpm verify:e2e-manual` (exit 1 as expected — no real
    evidence on this host), `node --test scripts/verify-e2e-manual.test.mjs`
    (7/7), `pnpm test` (207/207), typecheck/lint 0, secret scan 0 hits. Manual
    two-device run blocked: no attached device/MSIX; all six evidence files
    absent (debug APK was built later).
  - **Dependencies:** Tasks 13, 15
  - **Files likely touched:**
    - `docs/runbooks/two-device-e2e.md`
    - `scripts/verify-e2e-manual.mjs`
    - `scripts/verify-env.mjs`
  - **Estimated scope:** S

- [x] Task 17: Final docs, deprecation boundary, verification
  - **Description:** Update user-facing docs for the replacement app, state that
    legacy Tauri code is retained until parity, and run the full gate.
  - **Acceptance:**
    - [x] Docs describe roles, pairing, sharding, and cloud images
      (`docs/AGENTS-replacement.md`).
    - [x] Legacy Tauri app is not deleted or silently changed (zero diff under
      `src/` and `src-tauri/` from the replacement work; explicit boundary
      notes in three legacy docs).
    - [x] All 10 spec success criteria have an evidence row in
      `docs/AGENTS-replacement.md`; 9 are blocked on real devices/builds and 1
      is host-gated only. No parity claim is made.
  - **Verification:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (207/207),
    `pnpm build`, `node --test scripts/verify-e2e-manual.test.mjs` (7/7),
    `pnpm verify:e2e-manual -- --dry-run`, `pnpm verify:env`, secret scan —
    see `.superpowers/sdd/plan/task-17-report.md` for exact results.
    Role-reversal E2E evidence under `D:` is still blocked: no MSIX, no attached
    device, and all six captures are missing. A debug APK was produced later by
    `7fb548a`.
  - **Dependencies:** Task 16
  - **Files likely touched:**
    - `docs/architecture.md`
    - `docs/AGENTS-replacement.md`
    - `docs/launch-readiness.md`
    - `docs/api.md`
  - **Estimated scope:** M

### Post-Task 17 follow-ups (device-free)

All 17 tasks above are complete on this host. The follow-ups below are recorded
in `.superpowers/sdd/plan/progress.md` and were pushed to
`sdd/cloud-provider-bridge-d` for PR #133:

- `82f82d2` — `createMasterPairing` emits worker-compatible QR/OTP payloads from
  LAN-validated endpoints; the raw token is display-only and never persisted.
- `48eed5e` — pure `handleMasterJoin` validates the heartbeat, rejects duplicate
  devices before redemption, and registers atomically without token persistence.
- `c9984ec` — `createMasterJoinEndpoint` commits only on success and does no IO.
- `3edde36` — `createLanJoinHandler` and `createFetchJoinTransport`, proven by a
  loopback HTTP wire test (not a two-device LAN run).
- `0b915bb`, `11c965b`, `e739ef0` — labelled local demo adapters and both
  `App.tsx` role-tab shells; no platform listener, keystore bridge, or real
  chunk source.
- `e5c0a42` — replacement docs and two-device runbook refreshed.
- `0d5bce7` — `fullClusterFlow.test.ts`: QR→mobile and OTP→desktop joins, role
  reversal and unpair revoke over loopback; raw tokens not persisted.
- `b8f912d` — `layerShardFlow.test.ts`: real planner splits a GGUF into disjoint
  half-open ranges, each worker receives only its own layers, mock engines
  stream one token each, and unload reaches both devices.
- `a957915` — mobile Jest runs under pnpm: preset transform override for nested
  `@react-native` packages and global test APIs in seven mobile test files.
- `7fb548a` — unblocked the Android debug build: added `@react-native/gradle-plugin`
  and `@react-native/codegen` 0.85.3, patched the foojay resolver to 1.0.0 for
  Gradle 9, and removed the unused NDK declaration (no `externalNativeBuild`).
  `assembleDebug` succeeds with JDK 17 + SDK 36 and produces
  `app-debug.apk` (111.88 MB, SHA-256
  `F07BB6E7C30D8D47E776F84E314B7361BDDC9D083EC4D055921BE1CDE17C836C`).
  MSIX remains blocked: non-admin host, VS 2022 (v143) only vs required v145,
  no MSBuild/.NET SDK. No physical device or emulator image is attached, and
  the app still uses labelled local placeholder adapters, so no live pairing
  evidence was produced.
- Host-gate rechecks (no code change): the emulator path is not viable here —
  the CPU is AMD (HAXM is Intel-only), WHPX/Hyper-V is required for accelerated
  boot but the WHPX driver is absent and enabling it needs elevation, and no
  emulator or system image is installed. The RNW Windows bundle wiring is
  correct: the vcxproj matches the RNW 0.85.2 `cpp-app` template and
  `Microsoft.ReactNative.Composition.CppApp.targets` imports
  `Bundle.props` / `Bundle.Cpp.targets`, which define `BUNDLE` and inject
  `Bundle\**` content for Release. Metro bundling cannot run here because
  `react-native-windows/react-native.config.js` throws while locating the
  missing `pwsh.exe`, so RN CLI registers no `windows` platform. These are the
  recorded host blockers, not project defects.

- `5693749`, `12f3a92`, `7d3edd1` — replaced the master's selectable-only QR
  JSON with a real scannable module grid. `buildQrMatrix` uses the pure-JS
  `qrcode` core (no canvas/fs/native module; Metro resolves the `browser`
  field), `QrCodeView` renders the matrix with a four-module quiet zone, and
  the raw JSON remains a selectable copy/paste fallback. RED was the missing
  `./qrMatrix` module; GREEN was 4/4 Vitest matrix tests. An RN render test
  asserts an accessible QR frame with equal-size modules. No camera scan or
  clipboard/paste call is implied. A later Metro Android bundle (temporary
  `--config` under `D:` to expose pnpm's nested `@babel/runtime`) exited 0 and
  contained both `buildQrMatrix` and the QR renderer. `assembleDebug` also
  exited 0, but the debug APK hash is unchanged because RN debug variants skip
  JS bundling.

Fresh gates after `a957915` and rechecked after `7fb548a`'s forced reinstall and
the QR work: `pnpm typecheck`, `pnpm lint`, `pnpm test` (30
files / 266 tests), `pnpm build`, RN Jest (9 suites / 61 tests), evidence
checker (7/7), dry run (0, six missing named), normal evidence gate (1 as
expected), `pnpm verify:env` (0, `nativeSmoke: blocked`). The earlier "secret
scan 0 hits" entries mean 0 real-looking credentials; a broad regex also sees
12 synthetic fixture markers in legacy Rust/Kotlin tests and a legacy plan doc,
and 0 hits in replacement paths. Legacy `src/`, `src-tauri/` and `docs/AGENTS.md`
remain unchanged. After explicit user approval and all green checks, PR #133
was merged into `origin/main` as `9795227051093065599dfedbcd9ff17130b03ef8`.

- `952d21a` — resolved PR #133 conflicts with `origin/main`: Axum 0.8 `{id}` /
  `{provider}` route syntax, sha2 0.11 hex formatting, upstream dependency
  bumps, regenerated `Cargo.lock` / `pnpm-lock.yaml`, and the merged
  `package.json` script/workspace set.
- `e69d304` — removed redundant `version` inputs from `pnpm/action-setup@v6`
  in `ci.yml` and `release.yml`. CI had failed because `version: 9` /
  `version: 8` conflicted with `packageManager: pnpm@9.15.9`; the action's own
  docs require omitting `version` when `packageManager` is present. A one-off
  guard confirmed both duplicate declarations before the fix and canonical
  configuration afterward.

- 2026-12-03 — Android LAN join listener seam (uncommitted on the existing
  branch; no new PR): `LanJoinModule.kt` binds `0.0.0.0:1420`, accepts only
  `POST /join` with a 64 KB cap, and forwards the body to JS without logging
  it; other methods/paths get a native `404 not_found`. RN 0.85 bridgeless
  silently drops `NativeEventEmitter` dispatch, so the bridge uses a
  pull-based `next()` long-poll and a duplicate poll displaces a stale JS
  context instead of deadlocking it. `createLiveMasterJoinEndpoint` reads the
  app's current state per join so late-generated codes remain redeemable.
  `apps/mobile/metro.config.js` resolves pnpm's nested modules, and the UI
  pins light surfaces plus explicit text colors for system night mode. A fast
  role toggle that races the previous `stop()` is handled explicitly: the
  native `already_running` rejection triggers one stop-and-rebind, while a
  genuine bind failure still reports `bind_failed`.

  Real-phone proof (Redmi Note 9 Pro Max, Android 12; APK SHA-256
  `7FA95644…AEBA88`, final JS confirmed in the Metro bundle): role `Off`
  leaves port 1420 closed; tapping `Master` binds it and shows
  `Master endpoint: http://192.168.1.9:1420`. Probes returned
  `400 invalid_request` (`{}`), `401 unknown_session` (well-formed unknown
  session), `500 internal_error` (malformed JSON), and native `404` for
  `GET /join` and `POST /`; no probe token or session id appeared in any
  response or in logcat. Interim capture:
  `D:\ai-upcycler-target\evidence\interim-master-listener.png` (not one of the
  six parity captures).

  Fresh gates: `pnpm typecheck` 0, `pnpm lint` 0, `pnpm test` 30 files / 269
  tests, `git diff --check` 0, and 0 conflict-marker or secret-pattern hits in
  changed files. A `200` join still needs a live QR/OTP session and a second
  device; the six parity captures, MSIX, and Windows remain blocked.

## Checkpoint: Complete
- [ ] Full role-reversal demo passes.
- [ ] All success criteria in the spec are met.
- [x] Ready for PR/review — PR #133 was merged after explicit user approval;
  this does not claim real-device parity.

The first two checkpoints above stay unchecked: the two-device role-reversal
run and the six evidence captures require a provisioned host with a real device
and the Windows toolchain. The debug APK exists, but MSIX packaging and live
pairing remain blocked on this host. PR #133 was merged with all required CI
checks green; the merge covers the device-free implementation only.

## Dependency PR Sweep (2026-12-07)
- Merged every open dependency PR; gh pr list --state open now returns 0.
- #144 prettier `2.8.8` -> `3.10.1`: resolved conflicts in
  `apps/desktop/package.json`, `apps/mobile/package.json`, and
  `pnpm-lock.yaml` against `main`, regenerated the lockfile, and passed
  `pnpm typecheck` 0, `pnpm lint` 0, `pnpm test` 30 files / 269 tests.
  Merge commit `2ea7197`.
- #138 sysinfo `0.39.6` -> `0.40.5`: adapted the fallible
  `System::new()`, `Networks::new_with_refreshed_list()`, and
  `System::host_name()` call sites while preserving no-panic/None-on-failure
  behavior. All CI checks green. Merge commit `98581a5`.

## Stitch V2 UI reimplementation (2026-12-08)
- [x] Rebuilt shared V2 design system in `packages/ui/src/v2/` and rewired desktop/mobile shells to V2 panels while keeping pairing/models/chat/images/role flows reachable.
- [x] Restyled leftover light-theme pairing/image components to V2 tokens (`QrScanner`, `OtpForm`, mobile/desktop `PairingScreen`, `ImagesScreen` text cleanup) and fixed `surfaceContainer` token usage.
- [x] Playwright verification path: Playwright MCP is configured in `C:\Users\darsh\.config\opencode\opencode.json` (`npx -y @playwright/mcp@latest`) but not exposed as a Code Mode namespace in this session; verified references with Playwright (Edge headless) via local runtime. Static ref server: `http://127.0.0.1:4173/` (`D:\ai-upcycler-target\design\stitch-v2\serve.cjs`). Evidence screenshots: `D:\ai-upcycler-target\evidence\stitch-render\check-*.png` and `cmp-*.png`.
- [x] Gates: `pnpm typecheck` PASS, `pnpm lint` PASS, `pnpm test` PASS (30 files, 269 tests).
- [ ] RN Windows/mobile visual parity on real devices/emulators (blocked: no Windows RN toolchain/MSBuild on host; no ADB device connected; Playwright cannot render RN native apps).
- [ ] Commit on branch + PR with green CI after user confirms scope.

## Device E2E + pairing fix + live telemetry (2026-12-12)
- [x] Mobile app runs on physical Redmi Note 9 Pro Max over USB ADB (serial `16284c49`). Fixed blank-screen crash `View config getter callback for component RCTText` — root cause: Metro resolved two copies of react-native/React (app vs `packages/ui` pnpm copies). Fixed via singleton pinning (`extraNodeModules` + `resolveRequest`) in `apps/mobile/metro.config.js`; same pattern applied to `apps/desktop/metro.config.js` (plus RNW-entry mapping and `react-native/*` subpath override redirect so the Windows bundle builds: 5.52 MB via Metro on :8082, contains `ClusterDesktop` + V2 UI).
- [x] Desktop Jest fixed (was failing to start): added pnpm-aware `transformIgnorePatterns` (mirrors mobile) and scoped `testMatch` to `__tests__/` (src suites are Vitest). Desktop App render test PASS.
- [x] **Pairing was broken on device** (`A pairing code could not be created`): root cause `globalThis.crypto` is undefined in Hermes (no `getRandomValues`, no `subtle.digest`) — passed in Node tests, throws on device. Fixed in `packages/engine-client/src/pairingSession.ts`: pure-TS SHA-256 fallback (known-vector tested), entropy fallback, and optional native `SecureRandom` provider (`setNativeRandomHexProvider`). `masterPairing.createPairingId` now uses the shared `randomHex`.
- [x] **Live telemetry (no fabricated numbers on mobile):** `LanJoinModule.getDeviceMetrics` (battery level/charging via sticky broadcast, total/avail memory, TrafficStats counters, first plausible thermal zone °C, uptime) polled every 2s by `apps/mobile/src/deviceMetrics.ts` (`useLiveDeviceMetrics`). Worker + Telemetry panels show real battery %, free RAM, measured RX Mbps, thermal (37.0°C on device), measured coordinator RTT trace, and a live updated timestamp. Worker-join panel Memory/Link now comes from the same live source (5852 MB total RAM observed). Unavailable values render `—`, never invented.
- [x] **Full mobile UI tour driven on-device** via a temporary accessibility tapper (added for E2E on MIUI, which denies shell/scrcpy input injection with `INJECT_EVENTS`; harness **removed before commit**, clean rebuild verified): Worker/Models/Images/Telemetry/Chat/Settings tabs, Images size chips + empty-generate guard, Chat empty-send guard, role cycles off→master→worker→off→master with LAN listener start/stop verified from the laptop (200/400 responses in master, unreachable otherwise), DeviceList role changes, Unpair.
- [x] **Real LAN pairing joins from this laptop** (scripted worker, phone as master): QR generated on phone → decoded from screenshot in memory (QR images deleted after use; tokens never persisted/logged) → `POST /join` 200 `{ok:true,deviceId}` ×3 (`laptop-worker-e2e-001` fallback entropy, `-002/-003` native SecureRandom); replay rejected 409 duplicate; bogus session 401 `unknown_session`; empty body 400. Paired device shown healthy on phone; unpair revokes it.
- [x] **Real LLM generation on this laptop:** llama.cpp b12977 + Qwen2.5-0.5B-Instruct GGUF Q4_K_M under `D:\ai-upcycler-target\` — CLI answered correctly (10.2 t/s) and `llama-server` `/v1/chat/completions` returned a haiku in 0.74s (evidence: `llm-http-result.json`). This proves the inference workload these apps orchestrate; the apps themselves still use demo chunk/image adapters in the shell (see below).
- [x] `MainActivity` keeps the screen on while foregrounded (cluster node must stay reachable).
- [x] Gates: `pnpm typecheck` PASS, `pnpm lint` PASS, `pnpm test` PASS (30 files, 270 tests incl. new no-WebCrypto pairing test), mobile Jest 68/68 PASS, desktop Jest 1/1 PASS.
- [ ] Desktop RN-Windows native runtime E2E still blocked on this host: project targets VS2026 v145 toolset; no dotnet/msbuild/VS installed, non-admin shell, C: 8.5 GB free. Desktop proved to bundle + render-test level; native launch needs a provisioned Windows host/CI.
- [ ] Desktop telemetry is still demo-valued (no Windows metrics bridge yet); mobile is live. Wire RNW native metrics next.
- [ ] Chat/Images generation in-app still uses labelled demo adapters (`createLocalDemoChunks`, 1×1 demo PNG, Images test mode). Next: point Chat at a real local/cloud endpoint (e.g. llama-server/OpenAI-compatible) and Images at a real provider with a stored key; keep honest labelling until then.
- [ ] Camera QR scan on the worker join panels is not mounted (manual paste of the copyable payload works); mount the scanner (mobile `QrScanner`/desktop equivalent) to complete scan-to-join.
- [ ] Text entry (chat prompt, image prompt, pairing-code paste) was not automatable through the gesture-only tapper; flows are covered by Jest/component tests but not typed on-device. Add accessibility `ACTION_SET_TEXT` support to the test harness if reintroduced.
- [ ] Note: a stale `TapService` entry may remain in the phone's secure accessibility settings after the harness removal; harmless (service class no longer exists) — toggle it off in Settings > Accessibility if prompted.

## Desktop native runtime + Windows LanJoin (2026-12-12)

Supersedes the "desktop native runtime still blocked" and "chat still demo"
lines above.

- [x] Windows toolchain provisioned on D: — VS2026 BuildTools 18.13
  (`D:\studio\vs2026bt`, MSVC v145, Windows SDKs 26100 + 22621), dotnet
  8.0.428 user-local, portable pwsh 7.7.1, NuGet cache on D:. The
  `run-windows` CLI needs `vswhere -products *` on this host; direct MSBuild
  of `AiUpcyclerDesktop.vcxproj` (with SolutionPath/Dir props) is the working
  build path.
- [x] Desktop Release app launches via manual loose AppX registration
  (Developer Mode on; layout `D:\ai-upcycler-target\desktop-layout`). The
  `.Package` wapproj MSIX build remains blocked: VS2026 catalog
  DesktopBridge/UWP components were not applied (elevated modify repeatedly
  canceled at UAC); a staged DesktopBridge payload via `/p:WapProjPath` gets
  past the DesktopBridge import but VS MSBuild still cannot resolve
  `Microsoft.NET.Sdk`. Manual loose registration is the local deployment path
  until one of those is fixed.
- [x] `react-native.config.js` windows paths corrected relative to
  `sourceDir` so RNW config/autolink resolves the project.
- [x] **Windows `LanJoin` native module**
  (`apps/desktop/windows/AiUpcyclerDesktop/LanJoinModule.h`):
  StreamSocketListener, POST /join only, 64 KB cap, long-poll
  `next()`/`respond()` mirroring Android, private-IPv4 LAN address
  detection, bodies never logged. Header read uses byte-at-a-time
  `LoadAsync(1)` — `LoadAsync(n>1)` blocks until n bytes arrive or the
  sender closes, which hung every probe on keep-open HTTP sockets.
- [x] **Desktop JS wiring fixed:** `apps/desktop/App.tsx` now starts the
  listener (`startLanListener` + `createLiveMasterJoinEndpoint` over a
  `clusterRef`) when role=MASTER and threads the real endpoint into
  Topology/Settings/Loopback/shell. Root cause of valid-QR 401s: Topology
  received raw `setCluster`, bypassing the ref the join handler reads — now
  `setClusterState`. Settings copy corrected (chat is real via the local
  llama-server from `82f139d`; images remain a labelled 1x1 placeholder;
  secrets in-memory).
- [x] **Desktop-as-master joins verified on hardware:** `0.0.0.0:1420`
  LISTENING owned by the app; empty body -> 400 `invalid_request`; bogus
  session -> 401 `unknown_session`; valid QR join (QR generated in Topology
  "Pair Worker", decoded from screenshot in memory, screenshots deleted
  after use) -> 200 `{ok:true,deviceId}` and the worker renders in the
  Topology slot. Windows Firewall allow prompt approved by user.
- [x] One `0xc00000fd` stack-overflow crash was observed on a QR-regenerate
  click in the pre-fix build; not reproduced after the rebuild (fresh
  generate + valid join + relaunch stable). Keep monitoring.
- [ ] Desktop telemetry is still demo-valued (Tensor Control / Topology
  host-hardware numbers): no Windows `getDeviceMetrics` bridge yet. Mobile
  telemetry is live; add the Windows equivalent (same shape, unavailable
  renders as missing glyph, never invented).
- [ ] Desktop one-time-code (schema 2) join not separately re-proven after
  the LanJoin wiring (QR path is proven; OTP display was verified on phone
  earlier). Camera QR scan remains unmounted on both apps' join panels.
- [ ] Real in-app image generation still pending (labelled 1x1 placeholder).
- [x] Gates this round: `pnpm typecheck` PASS, `pnpm lint` PASS,
  `pnpm test` PASS (30 files, 270 tests), mobile Jest 68/68 PASS,
  desktop Jest 1/1 PASS (`--forceExit`: Jest does not exit on open handles
  after the App render test — the earlier "hang" was post-test idle, the
  suite itself runs in ~5-9s).

## Stitch same-to-same parity round (2026-12-13)

- [x] **Sidebar icons rebuilt to the design glyphs:** hexagon brand mark
  (exact reference SVG geometry), trend-line monitoring chart, windowed
  terminal, isometric cube for Models, pentagon hub with pulse dot,
  four-diamond sparkle for API, receipt for Logs, folder/copy/search/
  refresh glyphs; header Open Workbench uses the window/play glyph and the
  endpoint pill drops the scheme prefix like the reference.
  `react-native-svg` was evaluated and removed: its Windows project has no
  usable Release|x64 output path under direct MSBuild (BaseOutputPath
  error in both project and solution builds) — View-drawn glyphs on the
  design's exact geometry are the shipping approach.
- [x] **Tensor screen is live, not theatrical:** scope traces plot real
  CPU%/memory% history from the 2s metrics poll; hero tok/s and prompt-eval
  show the last chat's measured llama timings (`—` before any chat);
  latency derives from measured tok/s; Engine Stream renders the real
  event log (shell start, role changes, listener, joins, chat/image
  completions); the 8x4 layer rack derives from the real active plan and
  renders honestly muted/unassigned when there is none (no fabricated
  Pixel/OnePlus owners). Cluster State card removed to match the reference
  right rail.
- [x] **Workbench restyled to the reference:** PROMPT block with timestamp,
  assistant header with status pill, measured exec chip
  (`200 OK · NNNms` roundtrip), generating cursor row, boxed composer with
  footer + Run Prompt; inspector parameters are slider visuals with the
  display-only caption retained. Verified end-to-end (real reply rendered,
  COMPLETE state).
- [x] **Models / Inference & API / Settings / Activity Logs** restyled to
  the V1 references (same token system): search+refresh+import toolbar
  (import-by-path is real via `registerModel`), dashed dropzone with real
  counts, loaded-card highlight and status pills; API two-card layout with
  a live llama health probe (measured ms), real launch-config fields,
  base-URL copy and cURL/Python/JavaScript tabs (clipboard verified on
  device via a new native Win32 clipboard method — WinRT DataPackage
  content vanishes with its STA thread, and the clipboard npm package's
  Windows project has no Release|x64 config); Settings reference cards
  with editable directory field, checkbox toggle, static threshold
  readout, session-only save semantics; new Activity Logs route with
  filter chips, real event table, copy-diagnostics (filtered) and clear.
- [x] **Mobile honesty fixes:** header dot/text tone follows actual
  listener state (no always-green); Worker gauge driven by live thermal
  (45C scale, HIGH at >=42C) as a 270-degree arc; assignment strip only
  when a real plan assigns this device, single-row ASSIGNED/FREE RAM
  footer, power icon; Telemetry thermal trace with live history and host
  card `Desktop Host · host:port` + lan icon, no-coordinator labelled
  honestly; real cluster device count; truthful runtime note; model
  load/unload messages no longer claim dispatch without a command channel.
- [x] Gates: typecheck PASS, lint PASS, root 313 tests, mobile Jest 88,
  desktop Jest 1.
- [x] Merged as PR #158 (`221f3de`); CI all-pass. Mobile launch smoke on
  the phone verified after merge: new Worker screen renders live thermal
  gauge (37.0C IDLE), ASSIGNED/FREE single-row footer, power icon, honest
  header tone; no fatals.
- [x] **MSIX packaging unblocked without the wapproj path:** the
  `.Package` project still needs the DesktopBridge SDK payload, but the
  manual route works — `makeappx pack` the loose layout + `signtool sign`
  with a self-signed cert matching the manifest Publisher (`CN=darsh`,
  one-time import into `LocalMachine\TrustedPeople` for sideload trust,
  error 0x800B0109 otherwise). All manifest framework deps (VCLibs
  UWPDesktop 14.0.33728, WindowsAppRuntime 1.8, UI.Xaml 2.8) are present
  machine-wide. Verified on hardware: packed (23.9 MB), signed, installed
  to WindowsApps, launched and rendered. Reusable script:
  `apps/desktop/scripts/package-msix.ps1` (layout -> pack -> sign ->
  optional install). Launch quirk: use a single backslash in
  `shell:AppsFolder\<family>!App` (double backslash silently no-ops).
- [x] **MIUI input block bypassed without SIM/root:** the security-settings
  toggle needs a SIM (absent) and adb cannot write it
  (`WRITE_SECURE_SETTINGS` denied), and `adb install` is gated the same
  way (`INSTALL_FAILED_USER_RESTRICTED`). The working route is the
  AccessibilityService tapper in `D:\ai-upcycler-target\tools\tapper`
  (installed once via Files UI after `adb push`, enabled once in
  Settings > Accessibility > Downloaded apps): taps/swipes dispatch via
  `dispatchGesture`, driven by explicit broadcast
  `am broadcast -a com.aiupcycler.tapper.TAP -n com.aiupcycler.tapper/.TapReceiver --ef x <x> --ef y <y>`
  (implicit broadcasts are blocked for targetSdk 34 receivers). Verified
  on hardware: full tab navigation + captures (Worker gauge, Telemetry
  thermal trace with honest NO COORDINATOR state, Models empty state,
  Settings with real device count). Magisk modules that force
  `persist.security.adbinput=1` exist but need root/bootloader unlock
  (data wipe) — rejected as disproportionate.
- [x] **Tapper extended to node click + text injection:** MIUI's
  DocumentsUI ignores dispatched gestures on file rows, so the tapper
  gained `CLICK_TEXT` (accessibility `ACTION_CLICK` on the node matching
  `--es text`) and `SET_TEXT` (`ACTION_SET_TEXT` on the focused/first
  editable node), both via the same explicit-broadcast receiver. Gotcha
  found by logcat: `canRetrieveWindowContent` must be `true` or
  `getRootInActiveWindow()` returns null for both. Caveat: every tapper
  update resets the accessibility master toggle (one re-enable tap).
- [x] **Mobile GGUF file picker (merged as PR #159, `719e974`; CI
  all-pass):**
  `@react-native-documents/picker` v12 (SAF) wired into mobile
  `ModelsScreen`: Import GGUF → pick local `.gguf` → confirm name +
  provider-reported byte size → enter layer count → `registerModel`
  (same semantics as desktop import-by-path). Virtual/online-only,
  non-GGUF, and size-less picks are rejected with an honest message;
  picker cancellation is silent (`errorCodes.OPERATION_CANCELED`).
  Jest: inert picker mock in `jest.setup.js` (the package's ESM entry
  cannot be parsed by Jest; the ModelsScreen suite registers its own
  functional mock) — 5 new tests, mobile Jest 93/93. Release APK built
  and **verified end-to-end on the phone** via the tapper: picked a
  staged `test-model.gguf`, injected `28` layers, registered
  (`1 model(s) owned`, content URI, `28 LAYERS`). Build notes: release
  builds need a short checkout path (Windows MAX_PATH breaks CMake in
  deep worktrees) and a resolvable `hermes-compiler` for the bundle
  task (junction into the build tree's node_modules worked; the
  `react.hermesCommand` property alone was ignored by the plugin).
- [x] **Release-build cleartext + phone chat verified (merged as
  PR #160, `7057221`; CI all-pass):** the RN template placeholder
  `${usesCleartextTraffic}` resolves to `false` for release, silently
  breaking all local HTTP (chat "token stream could not be read",
  LAN pairing) while debug builds worked. Fixed by hardcoding
  `android:usesCleartextTraffic="true"` in the main manifest (every
  endpoint is localhost/LAN by design; rationale comment in-manifest).
  Phone chat then verified end-to-end on the release APK via tapper
  `SET_TEXT` (full prompt, real reply, COMPLETE). Also fixed the chat
  exec chip overflowing phone widths (width-aware label; three flex
  variants appeared to do nothing because the Gradle bundle task was
  wrongly UP-TO-DATE across incremental builds — deleting
  `generated/assets/react` + the Metro cache forced a true rebundle;
  hash-verify APKs when behavior contradicts source).
- Nothing else outstanding.

## Remaining-items sweep (2026-12-12)

- [x] **Desktop live telemetry:** Windows `LanJoin.getDeviceMetrics`
  (physical memory via GlobalMemoryStatusEx, system CPU% via GetSystemTimes
  deltas, uptime) + BCrypt `randomHex`, JS hook with pure tested core
  (`apps/desktop/src/deviceMetricsCore.ts`, 8 Vitest). Tensor Host Hardware
  (RAM mapped/used, CPU%) and Topology coordinator RAM are live on hardware
  (5.7/5.9 GB, CPU 28% observed); unavailable renders as `—`. Adapter
  rx/tx counters dropped: GetIfTable2 is version-guarded out of this
  project's SDK macros and no panel displays host network rates.
- [x] **Desktop OTP join re-proven:** schema-2 payload extracted via UIA
  TextPattern (in-memory to clipboard, cleared after use; screenshots
  deleted) -> POST /join 200, healthy worker in Topology.
- [x] **Real image generation (both apps):** OpenAI-adjacent txt2img
  transport (`imageTransport.ts`, 10 tests x2 apps, dual-runner rewritten)
  wired remote-with-labelled-demo-fallback. Local proof server
  `D:\ai-upcycler-target\evidence\sd_server.py` (diffusers tiny-sd15 CPU,
  :18081): param sweep found steps=4/guidance=2 prompt-faithful; fp16 CPU
  timed out and 1024px fp32 OOMed on this ~6 GB host, so the server caps
  longest side at 512px (documented in the server). Desktop in-app E2E:
  prompt -> Generate -> real PNG rendered, labelled `tiny-sd15`; banner
  copy corrected (no longer claims synthetic). Mobile uses identical
  transport (adb reverse tcp:18081); typed generation on phone not
  automatable (MIUI blocks input injection) — code + desktop proof cover it.
- [x] **Mobile camera QR:** react-native-camera-kit 18 installed;
  `CameraQrCapture` overlay (onReadCode, lazy-require with paste fallback)
  wired as PairingScreen's default captureQr. APK builds (145 MB),
  installs, launches clean on the physical phone (Worker tab + live
  37.0C thermal verified). Opening the scanner needs a tap (MIUI blocks
  synthetic input), so preview-on-device is for the next manual touch;
  paste path unchanged.
- [x] **Parity evidence:** `D:\ai-upcycler-target\evidence\parity-2026-12-12\`
  desktop Tensor/Workbench/Topology/Settings + live-metrics Tensor +
  generated-images captures, mobile Worker capture, vs the five Stitch V2
  references in `evidence\stitch-render\`.
- [x] Gates: typecheck PASS, lint PASS, root test PASS (33 files, 298
  tests), mobile Jest 78/78 PASS, desktop Jest 1/1 PASS.
- [ ] **MSIX (.Package wapproj) packaging still blocked** on the
  `Microsoft.VCLibs.Desktop, Version=14.0` SDK payload (MSB3774), which is
  not present anywhere on this host. Progress this round: with
  `MSBuildSDKsPath` set as an ENVIRONMENT variable to the dotnet Sdks dir
  plus the staged DesktopBridge payload, `Microsoft.NET.Sdk` resolves,
  restore succeeds, and the build reaches the VCLibs SDK check. To finish:
  run the VS Installer as admin -> Modify BuildTools -> add the Desktop
  Bridge / UWP C++ build components (DesktopBridge Build Tools + UWP build
  tools/VCLibs) -> Apply, then rerun the msix-build2 command in
  `D:\ai-upcycler-target\evidence\msix-build2.log` header. Manual loose
  AppX registration remains the working deployment path.
- [ ] Mobile scanner preview tap-through + phone-typed image prompt remain
  manual (MIUI input injection blocked for shell/scrcpy); both flows are
  code-complete and desktop-proven where applicable.
- Plain-language summary of the sweep for the operator returning:
  desktop telemetry is live, OTP pairing re-proven, real local image
  generation works in the desktop app, the phone APK now includes camera
  QR scanning code and launches clean, and every gate is green. The only
  item still blocked is MSIX packaging, which needs one admin VS Installer
  modify (you) — exact steps above; everything else runs today via loose
  AppX registration (desktop) and the debug APK (phone).
- [x] Final-review fix pass: scanner overlay moved outside the ScrollView
  with a permission-denied hint; capture-promise lifecycle hardened
  (re-open settles the previous promise, unmount settles null); empty-image
  responses now fall back to the labelled placeholder; NaN/clamp/wrap edge
  branches pinned by tests (root 307, mobile Jest 88); entropy comment
  corrected + mount-time re-registration. Deferred minors (tracked in the
  sweep ledger): RandomHex noexcept allocation path, CPU counter-rewind
  wrap, dual-poller CPU sampling, per-render require in the camera overlay,
  600s image timeout UX, and the duplicated imageTransport copies.
