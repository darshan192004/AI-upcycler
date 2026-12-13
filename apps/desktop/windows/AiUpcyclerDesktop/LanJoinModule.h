// LanJoinModule.h
// Windows counterpart of the Android LanJoin module: a plain
// StreamSocketListener that forwards each POST /join body to JS, where the
// shared createLanJoinHandler decides the response. This module never parses
// the pairing token and never logs request/response bodies. JS pulls one
// request at a time with a long-poll promise (next), mirroring Android.

#pragma once

#include "NativeModules.h"

#include <atomic>
#include <cctype>
#include <cstring>
#include <future>
#include <string>
#include <thread>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <queue>
#include <string>
#include <utility>
#include <vector>

#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Networking.Connectivity.h>
#include <winrt/Windows.Networking.Sockets.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Windows.ApplicationModel.DataTransfer.h>

#include <windows.h>
#include <bcrypt.h>

#pragma comment(lib, "bcrypt.lib")

using namespace winrt::Microsoft::ReactNative;
using namespace winrt::Windows::Foundation;
using namespace winrt::Windows::Networking;
using namespace winrt::Windows::Networking::Connectivity;
using namespace winrt::Windows::Networking::Sockets;
using namespace winrt::Windows::Storage::Streams;
using namespace winrt::Windows::ApplicationModel::DataTransfer;

REACT_MODULE(LanJoinModule, L"LanJoin")
struct LanJoinModule {

  REACT_INIT(Init)
  void Init(ReactContext const& /*reactContext*/) noexcept {}

  REACT_METHOD(Start, L"start")
  void Start(int64_t port, ReactPromise<JSValueObject> promise) noexcept {
    if (m_running.load()) {
      promise.Reject(ReactError{"already_running", "The LAN join listener is already running.", {}});
      return;
    }
    if (port < 1 || port > 65535) {
      promise.Reject(ReactError{"bind_failed", "The LAN join port is not valid.", {}});
      return;
    }
    BindAsync(port, promise);
  }

  REACT_METHOD(Stop, L"stop")
  void Stop(ReactPromise<void> promise) noexcept {
    StopInternal();
    promise.Resolve();
  }

  REACT_METHOD(Respond, L"respond")
  void Respond(std::string requestId, int64_t status, std::string body, ReactPromise<void> promise) noexcept {
    StreamSocket socket{nullptr};
    {
      std::lock_guard<std::mutex> lock(m_mutex);
      auto it = m_pending.find(requestId);
      if (it == m_pending.end()) {
        promise.Reject(ReactError{"unknown_request", "This join request is no longer waiting for a response.", {}});
        return;
      }
      socket = it->second;
      m_pending.erase(it);
    }
    WriteResponseAsync(socket, static_cast<uint32_t>(status), body, promise);
  }

  REACT_METHOD(Next, L"next")
  void Next(ReactPromise<JSValue> promise) noexcept {
    std::shared_ptr<ReactPromise<JSValue>> displaced;
    {
      std::lock_guard<std::mutex> lock(m_mutex);
      if (!m_queue.empty()) {
        auto [requestId, body] = std::move(m_queue.front());
        m_queue.pop();
        promise.Resolve(JSValueObject{{"requestId", JSValue(std::move(requestId))}, {"body", JSValue(std::move(body))}});
        return;
      }
      if (m_waitingNext) {
        displaced = m_waitingNext;
      }
      // ReactPromise is copyable but not move-assignable; share ownership.
      m_waitingNext = std::make_shared<ReactPromise<JSValue>>(promise);
    }
    if (displaced) {
      displaced->Resolve(JSValue());
    }
  }

  // Live host metrics mirroring Android's getDeviceMetrics shape: physical
  // memory, system-wide CPU percent (GetSystemTimes deltas; first call primes
  // the sample), and uptime. Missing fields stay missing — JS renders them
  // as unknown, never invented. (Adapter byte counters are not exposed:
  // GetIfTable2 is version-guarded out of this project's SDK macros.)
  REACT_METHOD(GetDeviceMetrics, L"getDeviceMetrics")
  void GetDeviceMetrics(ReactPromise<JSValueObject> promise) noexcept {
    JSValueObject result;
    try {
      MEMORYSTATUSEX mem{};
      mem.dwLength = sizeof(mem);
      if (GlobalMemoryStatusEx(&mem)) {
        result["totalMemBytes"] = JSValue(static_cast<double>(mem.ullTotalPhys));
        result["availMemBytes"] = JSValue(static_cast<double>(mem.ullAvailPhys));
      }

      FILETIME idle{};
      FILETIME kernel{};
      FILETIME user{};
      if (GetSystemTimes(&idle, &kernel, &user)) {
        uint64_t idleNow = FileTimeToU64(idle);
        uint64_t kernelNow = FileTimeToU64(kernel);
        uint64_t userNow = FileTimeToU64(user);
        std::lock_guard<std::mutex> lock(m_mutex);
        if (m_hasCpuSample) {
          uint64_t totalDelta = (kernelNow - m_lastKernel) + (userNow - m_lastUser);
          uint64_t idleDelta = idleNow - m_lastIdle;
          if (totalDelta > 0 && idleDelta <= totalDelta) {
            double cpu = 100.0 * static_cast<double>(totalDelta - idleDelta) /
                static_cast<double>(totalDelta);
            result["cpuPercent"] = JSValue(cpu);
          }
        }
        m_lastIdle = idleNow;
        m_lastKernel = kernelNow;
        m_lastUser = userNow;
        m_hasCpuSample = true;
      }

      result["uptimeMs"] = JSValue(static_cast<double>(GetTickCount64()));
    } catch (...) {
      // Resolve with whatever was collected; JS treats missing fields as unknown.
    }
    promise.Resolve(std::move(result));
  }

  // Copy text to the system clipboard. WinRT SetContent succeeds but the
  // content vanishes when the STA thread exits (ownership dies with the
  // apartment), so use the Win32 clipboard owned by the desktop window on a
  // short-lived STA thread, joined before settling.
  REACT_METHOD(SetClipboardText, L"setClipboardText")
  void SetClipboardText(std::string text, ReactPromise<void> promise) noexcept {
    auto task = std::packaged_task<bool()>([text]() -> bool {
      try {
        winrt::init_apartment(winrt::apartment_type::single_threaded);
      } catch (...) {
        return false;
      }
      if (!OpenClipboard(GetDesktopWindow())) {
        return false;
      }
      EmptyClipboard();
      int wlen = MultiByteToWideChar(CP_UTF8, 0, text.c_str(), -1, nullptr, 0);
      std::wstring wide(static_cast<size_t>(wlen > 0 ? wlen : 1), L'\0');
      if (wlen > 0) {
        MultiByteToWideChar(CP_UTF8, 0, text.c_str(), -1, wide.data(), wlen);
      }
      size_t bytes = wide.size() * sizeof(wchar_t);
      HGLOBAL mem = GlobalAlloc(GMEM_MOVEABLE, bytes);
      if (mem == nullptr) {
        CloseClipboard();
        return false;
      }
      void* dst = GlobalLock(mem);
      if (dst == nullptr) {
        GlobalFree(mem);
        CloseClipboard();
        return false;
      }
      std::memcpy(dst, wide.c_str(), bytes);
      GlobalUnlock(mem);
      HANDLE prev = SetClipboardData(CF_UNICODETEXT, mem);
      if (prev == nullptr) {
        GlobalFree(mem);
        CloseClipboard();
        return false;
      }
      CloseClipboard();
      winrt::uninit_apartment();
      return true;
    });
    auto future = task.get_future();
    std::thread worker(std::move(task));
    worker.join();
    if (future.get()) {
      promise.Resolve();
    } else {
      promise.Reject(ReactError{"clipboard_failed", "Could not copy to the clipboard.", {}});
    }
  }

  // Cryptographically secure hex (BCrypt), mirroring Android SecureRandom.
  // Used for pairing-token entropy; the byte count is clamped to [1, 1024].
  REACT_METHOD(RandomHex, L"randomHex")
  void RandomHex(int64_t byteCount, ReactPromise<JSValue> promise) noexcept {
    int64_t n = byteCount < 1 ? 1 : (byteCount > 1024 ? 1024 : byteCount);
    std::vector<unsigned char> bytes(static_cast<size_t>(n));
    NTSTATUS status = BCryptGenRandom(
        nullptr, bytes.data(), static_cast<ULONG>(bytes.size()),
        BCRYPT_USE_SYSTEM_PREFERRED_RNG);
    if (status != 0) {
      promise.Reject(ReactError{"random_failed", "Secure random generation failed.", {}});
      return;
    }
    static constexpr char kHex[] = "0123456789abcdef";
    std::string hex;
    hex.reserve(bytes.size() * 2);
    for (unsigned char b : bytes) {
      hex.push_back(kHex[b >> 4]);
      hex.push_back(kHex[b & 0xF]);
    }
    promise.Resolve(JSValue(hex));
  }

 private:
  static uint64_t FileTimeToU64(FILETIME const& ft) noexcept {
    return (static_cast<uint64_t>(ft.dwHighDateTime) << 32) | ft.dwLowDateTime;
  }

  static constexpr int64_t kMaxBodyBytes = 64 * 1024;
  static constexpr size_t kMaxHeaderBytes = 8 * 1024;
  static constexpr size_t kMaxHeaders = 64;

  IAsyncAction BindAsync(int64_t port, ReactPromise<JSValueObject> promise) {
    try {
      StreamSocketListener listener;
      listener.ConnectionReceived([this](StreamSocketListener const&, StreamSocketListenerConnectionReceivedEventArgs const& args) {
        (void)HandleConnectionAsync(args.Socket());
      });
      co_await listener.BindServiceNameAsync(std::to_wstring(port));
      {
        std::lock_guard<std::mutex> lock(m_mutex);
        m_listener = listener;
        m_running = true;
        m_boundPort = port;
      }
      JSValueObject result;
      result["address"] = JSValue(FindLanAddress());
      result["port"] = JSValue(port);
      promise.Resolve(std::move(result));
    } catch (...) {
      m_running = false;
      promise.Reject(ReactError{"bind_failed", "Could not start the LAN join listener.", {}});
    }
  }

  IAsyncAction HandleConnectionAsync(StreamSocket socket) {
    try {
      DataReader reader(socket.InputStream());
      std::string buffer;
      std::string headerBlock;
      size_t headerEnd = std::string::npos;
      while (headerEnd == std::string::npos) {
        // LoadAsync(n>1) blocks until n bytes arrive or the sender closes;
        // HTTP clients keep the socket open, so probe one byte at a time
        // until the header terminator shows up.
        uint32_t loaded = co_await reader.LoadAsync(1);
        if (loaded == 0) {
          socket.Close();
          co_return;
        }
        buffer += winrt::to_string(reader.ReadString(loaded));
        headerEnd = buffer.find("\r\n\r\n");
        if (headerEnd == std::string::npos) {
          headerEnd = buffer.find("\n\n");
        }
        if (buffer.size() > kMaxHeaderBytes && headerEnd == std::string::npos) {
          co_await WriteSimpleResponseAsync(socket, 400, "invalid_request");
          co_return;
        }
      }

      size_t lineEnd = buffer.find('\n');
      std::string requestLine = TrimCopy(buffer.substr(0, lineEnd));
      std::string headers = buffer.substr(lineEnd + 1, headerEnd - lineEnd - 1);
      std::string body = buffer.substr(headerEnd + (buffer[headerEnd] == '\r' || buffer.compare(headerEnd, 2, "\r\n") == 0 ? 4 : 2));

      if (!IsJoinRequest(requestLine)) {
        co_await WriteSimpleResponseAsync(socket, 404, "not_found");
        co_return;
      }

      auto contentLength = ParseContentLength(headers);
      if (!contentLength.has_value() || *contentLength < 1 || *contentLength > kMaxBodyBytes) {
        co_await WriteSimpleResponseAsync(socket, 400, "invalid_request");
        co_return;
      }

      while (static_cast<int64_t>(body.size()) < *contentLength) {
        uint32_t want = static_cast<uint32_t>(*contentLength - static_cast<int64_t>(body.size()));
        uint32_t loaded = co_await reader.LoadAsync(want);
        if (loaded == 0) {
          socket.Close();
          co_return;
        }
        body += winrt::to_string(reader.ReadString(loaded));
      }
      body.resize(static_cast<size_t>(*contentLength));
      reader.DetachStream();

      std::string requestId = winrt::to_string(winrt::to_hstring(winrt::Windows::Foundation::GuidHelper::CreateNewGuid()));
      Deliver(requestId, body, socket);
    } catch (...) {
      try {
        socket.Close();
      } catch (...) {
      }
    }
  }

  IAsyncAction WriteSimpleResponseAsync(StreamSocket socket, uint32_t status, std::string code) {
    std::string body = "{\"ok\":false,\"code\":\"" + code + "\"}";
    co_await WriteResponseCoreAsync(socket, status, body);
  }

  IAsyncAction WriteResponseAsync(StreamSocket socket, uint32_t status, std::string body, ReactPromise<void> promise) {
    try {
      co_await WriteResponseCoreAsync(socket, status, body);
    } catch (...) {
    }
    promise.Resolve();
  }

  IAsyncAction WriteResponseCoreAsync(StreamSocket socket, uint32_t status, std::string body) {
    DataWriter writer(socket.OutputStream());
    std::string response = "HTTP/1.1 " + std::to_string(status) + " " + ReasonPhrase(status) +
        "\r\nContent-Type: application/json\r\nContent-Length: " + std::to_string(body.size()) +
        "\r\nConnection: close\r\n\r\n" + body;
    writer.WriteString(winrt::to_hstring(response));
    co_await writer.StoreAsync();
    writer.DetachStream();
    socket.Close();
  }

  void Deliver(std::string requestId, std::string body, StreamSocket socket) {
    std::shared_ptr<ReactPromise<JSValue>> waiter;
    {
      std::lock_guard<std::mutex> lock(m_mutex);
      if (m_waitingNext) {
        waiter = m_waitingNext;
        m_waitingNext.reset();
      } else {
        m_pending[requestId] = socket;
        m_queue.emplace(std::move(requestId), std::move(body));
        return;
      }
    }
    {
      std::lock_guard<std::mutex> lock(m_mutex);
      m_pending[requestId] = socket;
    }
    waiter->Resolve(JSValueObject{{"requestId", JSValue(std::move(requestId))}, {"body", JSValue(std::move(body))}});
  }

  void StopInternal() {
    std::shared_ptr<ReactPromise<JSValue>> waiter;
    std::map<std::string, StreamSocket> pending;
    StreamSocketListener listener{nullptr};
    {
      std::lock_guard<std::mutex> lock(m_mutex);
      m_running = false;
      listener = m_listener;
      m_listener = nullptr;
      pending = std::move(m_pending);
      m_pending.clear();
      std::queue<std::pair<std::string, std::string>> empty;
      m_queue.swap(empty);
      waiter = m_waitingNext;
      m_waitingNext.reset();
    }
    if (listener) {
      listener.Close();
    }
    for (auto& [id, socket] : pending) {
      try {
        socket.Close();
      } catch (...) {
      }
    }
    if (waiter) {
      waiter->Reject(ReactError{"listener_stopped", "The LAN join listener stopped.", {}});
    }
  }

  static std::string TrimCopy(std::string_view s) {
    size_t b = 0;
    while (b < s.size() && std::isspace(static_cast<unsigned char>(s[b]))) b++;
    size_t e = s.size();
    while (e > b && std::isspace(static_cast<unsigned char>(s[e - 1]))) e--;
    return std::string(s.substr(b, e - b));
  }

  static bool IsJoinRequest(std::string_view requestLine) {
    // "POST /join HTTP/1.1"
    return requestLine.rfind("POST ", 0) == 0 && requestLine.find(" /join ") != std::string_view::npos;
  }

  static std::optional<int64_t> ParseContentLength(std::string_view headers) {
    std::istringstream in{std::string(headers)};
    std::string line;
    size_t count = 0;
    while (std::getline(in, line) && count++ < kMaxHeaders) {
      auto colon = line.find(':');
      if (colon == std::string_view::npos) continue;
      std::string name = TrimCopy(line.substr(0, colon));
      for (auto& c : name) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
      if (name == "content-length") {
        try {
          return std::stoll(TrimCopy(line.substr(colon + 1)));
        } catch (...) {
          return std::nullopt;
        }
      }
    }
    return std::nullopt;
  }

  static std::string ReasonPhrase(uint32_t status) {
    switch (status) {
      case 200: return "OK";
      case 400: return "Bad Request";
      case 401: return "Unauthorized";
      case 404: return "Not Found";
      case 409: return "Conflict";
      case 413: return "Payload Too Large";
      default: return "Internal Server Error";
    }
  }

  static bool IsPrivateIpv4(std::string_view host) {
    int parts[4] = {0, 0, 0, 0};
    size_t start = 0;
    for (int i = 0; i < 4; i++) {
      size_t dot = (i < 3) ? host.find('.', start) : std::string_view::npos;
      if (i < 3 && dot == std::string_view::npos) return false;
      std::string_view part = host.substr(start, (i < 3 ? dot : host.size()) - start);
      if (part.empty() || part.size() > 3) return false;
      if (part.size() > 1 && part[0] == '0') return false;
      for (char c : part) {
        if (!std::isdigit(static_cast<unsigned char>(c))) return false;
      }
      parts[i] = std::stoi(std::string(part));
      if (parts[i] > 255) return false;
      start = (i < 3) ? dot + 1 : host.size();
    }
    return parts[0] == 10 || (parts[0] == 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] == 192 && parts[1] == 168);
  }

  static std::optional<std::string> FindLanAddress() {
    std::optional<std::string> fallback;
    for (auto&& hostName : NetworkInformation::GetHostNames()) {
      if (hostName.Type() != HostNameType::Ipv4) continue;
      std::string name = winrt::to_string(hostName.DisplayName());
      if (!IsPrivateIpv4(name)) continue;
      // First private IPv4 wins (host names are ordered by connectivity
      // preference); adapter-type preference is unnecessary on Windows.
      if (!fallback.has_value()) {
        fallback = name;
      }
    }
    return fallback;
  }

  std::mutex m_mutex;
  StreamSocketListener m_listener{nullptr};
  std::atomic<bool> m_running{false};
  int64_t m_boundPort{0};
  uint64_t m_lastIdle{0};
  uint64_t m_lastKernel{0};
  uint64_t m_lastUser{0};
  bool m_hasCpuSample{false};
  std::queue<std::pair<std::string, std::string>> m_queue;
  std::shared_ptr<ReactPromise<JSValue>> m_waitingNext;
  std::map<std::string, StreamSocket> m_pending;
};
