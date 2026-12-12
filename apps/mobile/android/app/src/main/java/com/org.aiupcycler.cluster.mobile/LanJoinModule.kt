package org.aiupcycler.cluster.mobile

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.TrafficStats
import android.os.BatteryManager
import android.os.SystemClock
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import java.io.BufferedInputStream
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.security.SecureRandom
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Minimal master-side join listener. It owns a plain ServerSocket and forwards
 * each `POST /join` body to JS, where the tested `createLanJoinHandler` decides
 * the response. This module never parses the pairing token and never logs the
 * request body or the response body.
 */
class LanJoinModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private data class PendingResponse(val socket: Socket, val output: OutputStream)

  private data class JoinRequest(val requestId: String, val body: String)

  private val running = AtomicBoolean(false)
  private var server: ServerSocket? = null
  private val workers: ExecutorService = Executors.newCachedThreadPool()
  private val timeouts: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor()
  private val pending = ConcurrentHashMap<String, PendingResponse>()
  private val joinRequests = ConcurrentLinkedQueue<JoinRequest>()
  private val nextLock = Any()
  private var waitingForRequest: Promise? = null

  override fun getName(): String = NAME

  @ReactMethod
  fun start(port: Int, promise: Promise) {
    if (running.get()) {
      promise.reject(ERROR_ALREADY_RUNNING, "The LAN join listener is already running.")
      return
    }
    if (port !in 1..65535) {
      promise.reject(ERROR_BIND_FAILED, "The LAN join port is not valid.")
      return
    }
    try {
      val socket = ServerSocket()
      socket.reuseAddress = true
      socket.bind(InetSocketAddress("0.0.0.0", port))
      server = socket
      running.set(true)
      Thread({ acceptLoop(socket) }, "lan-join-accept").apply { isDaemon = true }.start()
      val result = Arguments.createMap()
      result.putInt("port", socket.localPort)
      result.putString("address", findLanAddress())
      promise.resolve(result)
    } catch (error: Exception) {
      running.set(false)
      closeQuietly(server)
      server = null
      promise.reject(ERROR_BIND_FAILED, "Could not start the LAN join listener.", error)
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    stopInternal()
    promise.resolve(null)
  }

  @ReactMethod
  fun respond(requestId: String, status: Int, body: String, promise: Promise) {
    val entry = pending.remove(requestId)
    if (entry == null) {
      promise.reject(ERROR_UNKNOWN_REQUEST, "This join request is no longer waiting for a response.")
      return
    }
    try {
      writeResponse(entry.output, status, body)
    } catch (_: Exception) {
      // The worker closed the socket first; there is nothing left to report.
    } finally {
      closeQuietly(entry.socket)
    }
    promise.resolve(null)
  }

  // NativeEventEmitter does not dispatch under the bridgeless (New Architecture)
  // runtime, so JS pulls the next request with a long-poll promise instead. A
  // duplicate poll means an old JS context reloaded without stopping; displace
  // it with null so its pump exits and the fresh context takes over.
  @ReactMethod
  fun next(promise: Promise) {
    var stale: Promise? = null
    synchronized(nextLock) {
      val queued = joinRequests.poll()
      if (queued != null) {
        promise.resolve(toWritable(queued))
        return
      }
      stale = waitingForRequest
      waitingForRequest = promise
    }
    stale?.resolve(null)
  }

  /** Cryptographically secure random hex (pairing tokens). Never logs output. */
  @ReactMethod
  fun randomHex(byteCount: Int, promise: Promise) {
    try {
      val bytes = ByteArray(byteCount.coerceIn(1, 64))
      SecureRandom().nextBytes(bytes)
      promise.resolve(bytes.joinToString("") { "%02x".format(it) })
    } catch (error: Exception) {
      promise.reject("random_failed", "Secure random generation failed.", error)
    }
  }

  /**
   * Real, live device metrics for the telemetry UI: battery level/charging
   * (sticky battery broadcast), memory totals (ActivityManager), device-wide
   * network byte counters since boot (TrafficStats; JS derives a rate), and
   * the first plausible thermal-zone temperature when the kernel exposes one
   * (absent on some OEM builds — then the key is omitted, never fabricated).
   */
  @ReactMethod
  fun getDeviceMetrics(promise: Promise) {
    try {
      val result = Arguments.createMap()

      val batteryIntent =
          reactContext.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      if (batteryIntent != null) {
        val level = batteryIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = batteryIntent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
        if (level >= 0 && scale > 0) {
          result.putDouble("batteryLevel", level * 100.0 / scale)
        }
        val status = batteryIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        result.putBoolean(
            "batteryCharging",
            status == BatteryManager.BATTERY_STATUS_CHARGING ||
                status == BatteryManager.BATTERY_STATUS_FULL,
        )
      }

      val activityManager =
          reactContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
      if (activityManager != null) {
        val info = ActivityManager.MemoryInfo()
        activityManager.getMemoryInfo(info)
        result.putDouble("totalMemBytes", info.totalMem.toDouble())
        result.putDouble("availMemBytes", info.availMem.toDouble())
      }

      val rxBytes = TrafficStats.getTotalRxBytes()
      if (rxBytes >= 0) {
        result.putDouble("rxBytes", rxBytes.toDouble())
      }
      val txBytes = TrafficStats.getTotalTxBytes()
      if (txBytes >= 0) {
        result.putDouble("txBytes", txBytes.toDouble())
      }

      readThermalCelsius()?.let { result.putDouble("thermalCelsius", it) }
      result.putDouble("uptimeMs", SystemClock.uptimeMillis().toDouble())
      promise.resolve(result)
    } catch (error: Exception) {
      promise.reject("metrics_failed", "Could not read device metrics.", error)
    }
  }

  private fun readThermalCelsius(): Double? {
    for (zone in 0 until 16) {
      try {
        val text = File("/sys/class/thermal/thermal_zone$zone/temp").readText().trim()
        val milliCelsius = text.toIntOrNull() ?: continue
        val celsius = milliCelsius / 1000.0
        if (celsius in 5.0..120.0) {
          return celsius
        }
      } catch (_: Exception) {
        continue
      }
    }
    return null
  }

  override fun invalidate() {
    stopInternal()
    workers.shutdownNow()
    timeouts.shutdownNow()
    super.invalidate()
  }

  private fun acceptLoop(socket: ServerSocket) {
    while (running.get()) {
      val client = try {
        socket.accept()
      } catch (_: Exception) {
        break
      }
      workers.execute {
        try {
          handle(client)
        } catch (_: Exception) {
          closeQuietly(client)
        }
      }
    }
  }

  private fun handle(client: Socket) {
    client.soTimeout = SOCKET_TIMEOUT_MS
    val input = BufferedInputStream(client.getInputStream())
    val requestLine = readLine(input)
    if (requestLine == null) {
      closeQuietly(client)
      return
    }
    val parts = requestLine.split(' ')
    if (parts.size < 3 || parts[0] != "POST" || parts[1] != JOIN_PATH) {
      writeSimpleResponse(client, 404, ERROR_NOT_FOUND)
      return
    }
    val contentLength = readContentLength(input)
    if (contentLength == null || contentLength !in 1..MAX_BODY_BYTES) {
      writeSimpleResponse(client, 400, ERROR_INVALID_REQUEST)
      return
    }
    val body = ByteArray(contentLength)
    var read = 0
    while (read < contentLength) {
      val count = input.read(body, read, contentLength - read)
      if (count < 0) break
      read += count
    }
    if (read != contentLength) {
      writeSimpleResponse(client, 400, ERROR_INVALID_REQUEST)
      return
    }
    val requestId = UUID.randomUUID().toString()
    pending[requestId] = PendingResponse(client, client.getOutputStream())
    timeouts.schedule({ expire(requestId) }, RESPONSE_TIMEOUT_MS, TimeUnit.MILLISECONDS)
    deliver(JoinRequest(requestId, String(body, Charsets.UTF_8)))
  }

  /** Hand a request to the single waiting JS poll, or queue it for the next one. */
  private fun deliver(request: JoinRequest) {
    var waiter: Promise? = null
    synchronized(nextLock) {
      waiter = waitingForRequest
      waitingForRequest = null
      if (waiter == null) {
        joinRequests.add(request)
      }
    }
    waiter?.resolve(toWritable(request))
  }

  private fun toWritable(request: JoinRequest): WritableMap {
    val map = Arguments.createMap()
    map.putString("requestId", request.requestId)
    map.putString("body", request.body)
    return map
  }

  private fun expire(requestId: String) {
    val entry = pending.remove(requestId) ?: return
    closeQuietly(entry.socket)
  }

  private fun stopInternal() {
    running.set(false)
    val socket = server
    server = null
    closeQuietly(socket)
    pending.values.forEach { closeQuietly(it.socket) }
    pending.clear()
    joinRequests.clear()
    val waiter = synchronized(nextLock) {
      val current = waitingForRequest
      waitingForRequest = null
      current
    }
    waiter?.reject(ERROR_LISTENER_STOPPED, "The LAN join listener stopped.")
  }

  private fun readContentLength(input: InputStream): Int? {
    var length: Int? = null
    var headerCount = 0
    while (headerCount < MAX_HEADERS) {
      val line = readLine(input) ?: return null
      if (line.isEmpty()) return length
      headerCount += 1
      val separator = line.indexOf(':')
      if (separator <= 0) continue
      if (line.substring(0, separator).trim().equals("Content-Length", ignoreCase = true)) {
        length = line.substring(separator + 1).trim().toIntOrNull()
      }
    }
    return length
  }

  /** Reads one CRLF/LF-terminated header line without buffering past it. */
  private fun readLine(input: InputStream): String? {
    val builder = StringBuilder()
    while (builder.length <= MAX_HEADER_LINE) {
      val next = input.read()
      if (next < 0) return if (builder.isEmpty()) null else builder.toString()
      if (next == '\n'.code) {
        if (builder.isNotEmpty() && builder.last() == '\r') {
          builder.setLength(builder.length - 1)
        }
        return builder.toString()
      }
      builder.append(next.toChar())
    }
    return null
  }

  private fun writeSimpleResponse(client: Socket, status: Int, code: String) {
    try {
      writeResponse(client.getOutputStream(), status, "{\"ok\":false,\"code\":\"$code\"}")
    } catch (_: Exception) {
      // Nothing to report to a worker that already disconnected.
    } finally {
      closeQuietly(client)
    }
  }

  private fun writeResponse(output: OutputStream, status: Int, body: String) {
    val bytes = body.toByteArray(Charsets.UTF_8)
    val head = buildString {
      append("HTTP/1.1 $status ${reason(status)}\r\n")
      append("Content-Type: application/json\r\n")
      append("Content-Length: ${bytes.size}\r\n")
      append("Connection: close\r\n\r\n")
    }
    output.write(head.toByteArray(Charsets.US_ASCII))
    output.write(bytes)
    output.flush()
  }

  private fun reason(status: Int): String = when (status) {
    200 -> "OK"
    400 -> "Bad Request"
    401 -> "Unauthorized"
    404 -> "Not Found"
    409 -> "Conflict"
    413 -> "Payload Too Large"
    else -> "Internal Server Error"
  }

  private fun findLanAddress(): String? {
    val candidates = mutableListOf<Pair<String, String>>()
    try {
      for (networkInterface in NetworkInterface.getNetworkInterfaces()) {
        if (!networkInterface.isUp || networkInterface.isLoopback) continue
        for (address in networkInterface.inetAddresses) {
          if (address !is Inet4Address || address.isLoopbackAddress) continue
          val host = address.hostAddress ?: continue
          if (isPrivateIpv4(host)) {
            candidates.add(networkInterface.name.lowercase() to host)
          }
        }
      }
    } catch (_: Exception) {
      return null
    }
    return (
        candidates.firstOrNull {
          it.first.contains("wlan") || it.first.contains("wifi")
        } ?: candidates.firstOrNull()
        )?.second
  }

  private fun isPrivateIpv4(host: String): Boolean {
    val parts = host.split('.')
    if (parts.size != 4) return false
    val bytes = parts.map { it.toIntOrNull() ?: return false }
    if (bytes.any { it !in 0..255 }) return false
    val first = bytes[0]
    val second = bytes[1]
    return first == 10 ||
        (first == 172 && second in 16..31) ||
        (first == 192 && second == 168)
  }

  private fun closeQuietly(socket: Socket?) {
    try {
      socket?.close()
    } catch (_: Exception) {
      // Already closed.
    }
  }

  private fun closeQuietly(socket: ServerSocket?) {
    try {
      socket?.close()
    } catch (_: Exception) {
      // Already closed.
    }
  }

  companion object {
    const val NAME = "LanJoin"
    private const val JOIN_PATH = "/join"
    private const val MAX_BODY_BYTES = 64 * 1024
    private const val MAX_HEADERS = 64
    private const val MAX_HEADER_LINE = 8 * 1024
    private const val SOCKET_TIMEOUT_MS = 10_000
    private const val RESPONSE_TIMEOUT_MS = 15_000L
    private const val ERROR_ALREADY_RUNNING = "already_running"
    private const val ERROR_BIND_FAILED = "bind_failed"
    private const val ERROR_UNKNOWN_REQUEST = "unknown_request"
    private const val ERROR_LISTENER_STOPPED = "listener_stopped"
    private const val ERROR_NOT_FOUND = "not_found"
    private const val ERROR_INVALID_REQUEST = "invalid_request"
  }
}
