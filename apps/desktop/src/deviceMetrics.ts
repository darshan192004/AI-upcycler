import { useEffect, useRef, useState } from 'react';
import { NativeModules } from 'react-native';
import {
  normalizeDesktopMetrics,
  type CounterSample,
  type DesktopDeviceMetrics,
  type NativeMetricsMap,
} from './deviceMetricsCore';

export {
  formatBytes,
  formatRamLine,
  normalizeDesktopMetrics,
  type CounterSample,
  type DesktopDeviceMetrics,
  type NativeMetricsMap,
} from './deviceMetricsCore';

/**
 * Live host metrics hook over the Windows native bridge
 * (`LanJoin.getDeviceMetrics`: physical memory, system-wide CPU percent from
 * `GetSystemTimes` deltas, uptime). Polls every 2s while
 * mounted; every field stays `null` until the first real sample (UI renders
 * `—`, never fabricated). Pure normalization lives in `./deviceMetricsCore`.
 */

interface LanJoinNativeModule {
  getDeviceMetrics?: () => Promise<NativeMetricsMap>;
  randomHex?: (byteCount: number) => Promise<string>;
  setClipboardText?: (text: string) => Promise<void>;
}

export function lanJoinNativeModule(): LanJoinNativeModule | null {
  const candidate: unknown = (NativeModules as Record<string, unknown>).LanJoin;
  if (candidate === null || typeof candidate !== 'object') {
    return null;
  }
  return candidate as LanJoinNativeModule;
}

const EMPTY: DesktopDeviceMetrics = {
  available: false,
  totalMemBytes: null,
  availMemBytes: null,
  memUsedFraction: null,
  cpuPercent: null,
  rxMbps: null,
  txMbps: null,
  uptimeMs: null,
  updatedAt: null,
};

export function useLiveDeviceMetrics(pollMs = 2000): DesktopDeviceMetrics {
  const [metrics, setMetrics] = useState<DesktopDeviceMetrics>(EMPTY);
  const previousCounters = useRef<CounterSample | null>(null);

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
      const normalized = normalizeDesktopMetrics(raw, previousCounters.current, now);
      if (typeof raw.rxBytes === 'number' && typeof raw.txBytes === 'number') {
        previousCounters.current = { rxBytes: raw.rxBytes, txBytes: raw.txBytes, at: now };
      }
      setMetrics(normalized);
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
