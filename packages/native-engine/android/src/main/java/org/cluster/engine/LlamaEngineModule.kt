package org.cluster.engine

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * COMPILE-UNVERIFIED SKELETON — do not treat this file as build evidence.
 *
 * Android JNI seam for the five-method `NativeEngine` contract defined in
 * `packages/native-engine/src/types.ts`. The TypeScript side stringifies the
 * typed payloads (PlacementPlan / ForwardInput) and parses the string results,
 * so this module only validates state, delegates to the Rust FFI adapter, and
 * rejects with fixed codes (never with native exception text).
 *
 * This host has no Android SDK / JDK 17, so this file has not been compiled,
 * no APK was produced, and no library was loaded. The first provisioned-host
 * checkpoint must build it and verify each method against the real adapter;
 * until then it documents the boundary only.
 */
class LlamaEngineModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

    override fun getName(): String = MODULE_NAME

    private var loaded: Boolean = false

    @ReactMethod
    fun load(modelPath: String, promise: Promise) {
        if (modelPath.isBlank()) {
            promise.reject(ERR_INVALID_INPUT, MSG_INVALID_INPUT)
            return
        }
        try {
            nativeLoad(modelPath)
            loaded = true
            promise.resolve(null)
        } catch (_: Exception) {
            promise.reject(ERR_ENGINE, MSG_ENGINE)
        }
    }

    @ReactMethod
    fun placeLayers(planJson: String, promise: Promise) {
        if (!loaded) {
            promise.reject(ERR_NOT_LOADED, MSG_NOT_LOADED)
            return
        }
        if (planJson.isBlank()) {
            promise.reject(ERR_INVALID_INPUT, MSG_INVALID_INPUT)
            return
        }
        try {
            nativePlaceLayers(planJson)
            promise.resolve(null)
        } catch (_: Exception) {
            promise.reject(ERR_ENGINE, MSG_ENGINE)
        }
    }

    @ReactMethod
    fun forward(requestJson: String, promise: Promise) {
        if (!loaded) {
            promise.reject(ERR_NOT_LOADED, MSG_NOT_LOADED)
            return
        }
        if (requestJson.isBlank()) {
            promise.reject(ERR_INVALID_INPUT, MSG_INVALID_INPUT)
            return
        }
        try {
            promise.resolve(nativeForward(requestJson))
        } catch (_: Exception) {
            promise.reject(ERR_ENGINE, MSG_ENGINE)
        }
    }

    @ReactMethod
    fun unload(promise: Promise) {
        try {
            nativeUnload()
            loaded = false
            promise.resolve(null)
        } catch (_: Exception) {
            promise.reject(ERR_ENGINE, MSG_ENGINE)
        }
    }

    @ReactMethod
    fun telemetry(promise: Promise) {
        try {
            // Engine RAM only; bandwidth/pairing health is joined by the master.
            promise.resolve(nativeTelemetry())
        } catch (_: Exception) {
            promise.reject(ERR_ENGINE, MSG_ENGINE)
        }
    }

    private external fun nativeLoad(modelPath: String)
    private external fun nativePlaceLayers(planJson: String)
    private external fun nativeForward(requestJson: String): String
    private external fun nativeUnload()
    private external fun nativeTelemetry(): String

    companion object {
        private const val MODULE_NAME = "LlamaEngine"
        private const val ERR_INVALID_INPUT = "invalid_input"
        private const val ERR_NOT_LOADED = "not_loaded"
        private const val ERR_ENGINE = "engine_failed"
        private const val MSG_INVALID_INPUT = "The native engine request was invalid."
        private const val MSG_NOT_LOADED = "Layers must be loaded before this operation."
        private const val MSG_ENGINE = "The local engine could not complete the request."

        // TODO(provisioned-host): load the Rust adapter via System.loadLibrary once
        // the JNI artifacts are produced for this ABI.
        init {
            // System.loadLibrary("ai_upcycler_engine_jni")
        }
    }
}
