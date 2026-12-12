import { useEffect, useRef, useState } from 'react';
import { NativeModules } from 'react-native';

/**
 * Live device metrics from the Android native bridge (`LanJoin.getDeviceMetrics`:
 * battery, memory, network counters, thermal when the kernel exposes it).
 * Polls every 2s while mounted. Every field is `null` until the first real
 * sample arrives or when the native module is absent — values are never
 * fabricated; the UI renders `—` for nulls.
 */

export interface LiveDeviceMetrics {
  available: boolean;
  batteryPercent: number | null;
  charging: boolean;
  totalMemBytes: number | null;
  availMemBytes: number | null;
  memUsedFraction: number | null;
  /** Measured receive rate in Mbps from counter deltas; null until 2+ samples. */
  rxMbps: number | null;
  thermalC: number | null;
  updatedAt: number | null;
}

interface NativeMetricsMap {
  batteryLevel?: number;
  batteryCharging?: boolean;
  totalMemBytes?: number;
  availMemBytes?: number;
  rxBytes?: number;
  txBytes?: number;
  thermalCelsius?: number;
  uptimeMs?: number;
}

interface LanJoinNativeModule {
  getDeviceMetrics?: () => Promise<NativeMetricsMap>;
  randomHex?: (byteCount: number) => Promise<string>;
}

export function lanJoinNativeModule(): LanJoinNativeModule | null {
  const candidate: unknown = (NativeModules as Record<string, unknown>).LanJoin;
  if (candidate === null || typeof candidate !== 'object') {
    return null;
  }
  return candidate as LanJoinNativeModule;
}

const EMPTY: LiveDeviceMetrics = {
  available: false,
  batteryPercent: null,
  charging: false,
  totalMemBytes: null,
  availMemBytes: null,
  memUsedFraction: null,
  rxMbps: null,
  thermalC: null,
  updatedAt: null,
};

export function useLiveDeviceMetrics(pollMs = 2000): LiveDeviceMetrics {
  const [metrics, setMetrics] = useState<LiveDeviceMetrics>(EMPTY);
  const previousRx = useRef<{ bytes: number; at: number } | null>(null);

  useEffect(() => {
    const native = lanJoinNativeModule();
    if (typeof native?.getDeviceMetrics !== 'function') {
      return undefined;
    }
    let cancelled = false;

    const poll = async (): Promise<void> => {
      let raw: NativeMetricsMap;
      try {
        raw = await native.getDeviceMetrics!();
      } catch {
        return;
      }
      if (cancelled) {
        return;
      }
      const now = Date.now();
      let rxMbps: number | null = null;
      if (typeof raw.rxBytes === 'number') {
        const prev = previousRx.current;
        if (prev !== null && now > prev.at && raw.rxBytes >= prev.bytes) {
          rxMbps = ((raw.rxBytes - prev.bytes) * 8) / ((now - prev.at) / 1000) / 1_000_000;
        }
        previousRx.current = { bytes: raw.rxBytes, at: now };
      }
      const total = raw.totalMemBytes ?? null;
      const avail = raw.availMemBytes ?? null;
      setMetrics({
        available: true,
        batteryPercent: typeof raw.batteryLevel === 'number' ? raw.batteryLevel : null,
        charging: raw.batteryCharging === true,
        totalMemBytes: total,
        availMemBytes: avail,
        memUsedFraction:
          total !== null && avail !== null && total > 0 ? Math.min(1, Math.max(0, 1 - avail / total)) : null,
        rxMbps,
        thermalC: typeof raw.thermalCelsius === 'number' ? raw.thermalCelsius : null,
        updatedAt: now,
      });
    };

    void poll();
    const timer = setInterval(() => void poll(), pollMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pollMs]);

  return metrics;
}

/** Human-readable byte size (GiB/MiB) or an em dash when unknown. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return '—';
  }
  if (bytes >= 1024 ** 3) {
    return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  }
  if (bytes >= 1024 ** 2) {
    return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}
