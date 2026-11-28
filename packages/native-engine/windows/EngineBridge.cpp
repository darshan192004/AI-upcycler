// COMPILE-UNVERIFIED SKELETON — do not treat this file as build evidence.
//
// Windows FFI seam for the five-method `NativeEngine` contract defined in
// `packages/native-engine/src/types.ts`. A small C ABI is used on purpose: the
// React Native Windows module binds these exports, and the legacy Tauri shell
// is not pulled into either app (see docs/adr/0002-native-engine.md).
//
// This host has no dotnet / VS 2026 / MSBuild / Windows App SDK, so this file
// has not been compiled, no MSIX was produced, and no library was loaded. The
// first provisioned-host checkpoint must build it against the Rust adapter and
// verify each method before real layer sharding is claimed.
//
// Error discipline: the caller receives a stable code, never native exception
// text, matching the TS typed-outcome rule.

#include <cstdint>
#include <cstdlib>
#include <cstring>

namespace {

// Stable codes shared with the TypeScript boundary.
constexpr int kOk = 0;
constexpr int kInvalidInput = 1;
constexpr int kNotLoaded = 2;
constexpr int kEngineFailed = 3;

bool g_loaded = false;

// Forward declarations for the Rust FFI adapter (implemented in the adapter
// crate, not in this skeleton). The TS layer stringifies PlacementPlan /
// ForwardInput and parses the string results.
extern "C" int ai_core_load(const char* model_path);
extern "C" int ai_core_place_layers(const char* plan_json);
extern "C" int ai_core_forward(const char* request_json, char** out_json);
extern "C" int ai_core_unload();
extern "C" int ai_core_telemetry(char** out_json);

bool is_blank(const char* value) {
    return value == nullptr || std::strlen(value) == 0;
}

}  // namespace

extern "C" {

// NativeEngine.load(modelPath)
int ai_engine_load(const char* model_path) {
    if (is_blank(model_path)) {
        return kInvalidInput;
    }
    if (ai_core_load(model_path) != kOk) {
        return kEngineFailed;
    }
    g_loaded = true;
    return kOk;
}

// NativeEngine.placeLayers(planJson)
int ai_engine_place_layers(const char* plan_json) {
    if (!g_loaded) {
        return kNotLoaded;
    }
    if (is_blank(plan_json)) {
        return kInvalidInput;
    }
    return ai_core_place_layers(plan_json) == kOk ? kOk : kEngineFailed;
}

// NativeEngine.forward(requestJson) -> outputJson. Caller frees with
// ai_engine_free_string; no native error text is returned.
int ai_engine_forward(const char* request_json, char** out_json) {
    if (out_json == nullptr) {
        return kInvalidInput;
    }
    *out_json = nullptr;
    if (!g_loaded) {
        return kNotLoaded;
    }
    if (is_blank(request_json)) {
        return kInvalidInput;
    }
    return ai_core_forward(request_json, out_json) == kOk ? kOk : kEngineFailed;
}

// NativeEngine.unload()
int ai_engine_unload() {
    const int result = ai_core_unload();
    g_loaded = false;
    return result == kOk ? kOk : kEngineFailed;
}

// NativeEngine.telemetry() -> telemetryJson (engine RAM only; the master joins
// bandwidth and pairing health).
int ai_engine_telemetry(char** out_json) {
    if (out_json == nullptr) {
        return kInvalidInput;
    }
    *out_json = nullptr;
    return ai_core_telemetry(out_json) == kOk ? kOk : kEngineFailed;
}

// The ai_core_* adapter must allocate out_json with malloc so this matches.
void ai_engine_free_string(char* value) {
    std::free(value);
}

}  // extern "C"

// TODO(provisioned-host): supply the ai_core_* adapter implementation and a
// build target that produces the DLL alongside the React Native Windows module.
