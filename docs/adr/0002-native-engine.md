# ADR-0002: Wrap the Rust core behind a narrow native engine boundary

**Date**: 2026-11-29
**Status**: accepted
**Deciders**: device owner (user, via ADR-0001), AI implementation agent

## Context

The replacement Android + Windows app must shard one GGUF's layers across
devices and stream chat/vision tokens from whichever device is master. ADR-0001
selected "wrap the existing Rust core engine" but required Task 9 to prove that
reuse is viable before the rest of Phase 2 builds on it. The existing code
already contains a distributed pipeline, a worker RPC surface, a GGUF/tokenizer
reader, and telemetry; the new app needs a stable TypeScript-facing contract
that both React Native platforms can bind without importing the legacy Tauri
shell.

Task 9 exercised the TS-side contract with a deterministic mock
(`packages/native-engine/src/{types,mockEngine,*.test}.ts`) and inspected the
legacy Rust sources rather than attempting a rewrite on a host that has no
Android SDK/JDK 17 and no .NET/VS 2026/MSBuild.

## Decision

Reuse the existing Rust core and worker engine; **do not rewrite** distributed
inference in TypeScript for v1. Expose them through a narrow native boundary
with exactly five operations: `load`, `placeLayers`, `forward`, `unload`, and
`telemetry` (`NativeEngine` in `packages/native-engine/src/types.ts`). The
master drives layer placement from the shared `PlacementPlan`; the platform
layer supplies the FFI/JNI bridge, and the TypeScript side talks only to that
contract. Platform library loading remains a gating integration step, not a
reason to rewrite the engine.

## Evidence

| Capability needed by the replacement app | Existing source evidence |
|---|---|
| Hold layer ranges across many forwards; ordered activation flow; rollback on failed load | `core/src/rpc/engine.rs` `LoadedPipeline` (lines 101-140): stages sorted by `start_layer`, plan validated before dialing, activations threaded in ascending order, unload releases worker RAM |
| Fail-fast, non-downgrading worker transport | `core/src/rpc/engine.rs` `WorkerTransportSource` / `load_secure` (lines 63-99, 144-159): transports resolved before the first dial; no plaintext fallback |
| Master-side driver seam with hermetic testability | `core/src/api/distributed.rs` `PipelineDriver` (lines 49-72): `ensure_loaded`, `forward`, `reset`; `LoadedPipelineDriver` uses the real pipeline |
| Wire contract for layer lifecycle and health | `proto/cluster_rpc.proto` `WorkerService`: `Handshake`, `LoadLayers`, `ExecuteForward`, `UnloadLayers`, `GetHealthStatus`, `Benchmark` |
| Real GGUF layer load/unload on the worker | `worker/src/engine.rs` `load_layers` / `unload_layers` (lines 176-291) with `LoadLayersResponse.allocated_ram_bytes` / `freed_ram_bytes` |
| GGUF metadata and tokenizer decode | `model-io/src/gguf.rs`, `model-io/src/tokenizer.rs`, `model-io/src/lib.rs` |
| RAM/health and generation telemetry | `core/src/telemetry.rs` `WorkerHealth` (lines 35-50, includes `supports_compute`) and `GenerationMetrics` (lines 61-72) |
| Mock proves the TS contract device-free | `packages/native-engine/src/mockEngine.test.ts`: ordered commands `load → placeLayers → telemetry → forward → unload`, exact plan payload, deterministic synthetic token, cleared state after unload |

## Alternatives Considered

### Rewrite the pipeline in TypeScript / React Native
- **Pros**: one language for both apps; no FFI build matrix.
- **Cons**: would discard proven plan validation, tensor ordering, last-row-logits
  handling, sampling, and recovery; high risk for the sharding demo.
- **Why not**: ADR-0001 requires evidence that reuse is impossible first, and the
  cited sources show reuse is viable.

### Direct cdylib from the existing Tauri shell crate
- **Pros**: no new crate.
- **Cons**: `src-tauri/Cargo.toml` documents that a cdylib of the Tauri graph
  makes the MinGW linker emit "export ordinal too large"; the shell is rlib-only.
  It also leaks Tauri lifecycle into both mobile apps.
- **Why not**: a narrow FFI adapter over `ai-upcycler-core` is a smaller surface.

### Host-only `llama-server` for every role
- **Pros**: already works for local chat (`core/src/api/llama.rs`).
- **Cons**: no layer sharding across devices; contradicts the accepted spec.
- **Why not**: keep it only as the documented host fallback, not the cluster path.

## Consequences

### Positive
- Phase 2 can build against one stable, device-free TS contract while the
  platform bridges are implemented separately.
- Existing plan validation, fail-fast transport, and telemetry semantics are
  preserved instead of being re-derived in TypeScript.
- The mock gives deterministic evidence for command ordering and state cleanup
  without a paired device.

### Negative
- Two FFI bridges (Android JNI, Windows native module) are still required, and
  each must ship the Rust core artifacts for its platform.
- TS `EngineTelemetry` is deliberately narrower than Rust `WorkerHealth`;
  bandwidth and pairing health stay in device state and must be joined by the
  master.
- The default GGUF in ADR-0001 (Gemma 3 4B Q4 vision) is not the legacy
  discovery default in `core/src/api/llama.rs`; model catalog work must handle
  that explicitly in Task 10.

### Risks
- **Native library load is unverified on this host**: no Android SDK/JDK 17 and
  no .NET/VS 2026/MSBuild, so no APK/MSIX was built and no platform library was
  loaded. This acceptance item is blocked, not passed. Mitigation: the first
  provisioned-host checkpoint must load the bridge on both platforms before
  real layer sharding is claimed.
- **ABI drift**: the five-method TS contract could diverge from the Rust
  adapter. Mitigation: keep the adapter map explicit and extend the ordered mock
  tests whenever a method is added.
- **Tauri-only artifacts**: legacy Tauri code stays untouched until parity; this
  decision does not permit deleting or silently changing it.
