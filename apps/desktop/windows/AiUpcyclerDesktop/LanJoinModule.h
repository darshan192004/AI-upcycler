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
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <queue>
#include <string>
#include <utility>

#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Networking.Connectivity.h>
#include <winrt/Windows.Networking.Sockets.h>
#include <winrt/Windows.Storage.Streams.h>

using namespace winrt::Microsoft::ReactNative;
using namespace winrt::Windows::Foundation;
using namespace winrt::Windows::Networking;
using namespace winrt::Windows::Networking::Connectivity;
using namespace winrt::Windows::Networking::Sockets;
using namespace winrt::Windows::Storage::Streams;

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

 private:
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
  std::queue<std::pair<std::string, std::string>> m_queue;
  std::shared_ptr<ReactPromise<JSValue>> m_waitingNext;
  std::map<std::string, StreamSocket> m_pending;
};
