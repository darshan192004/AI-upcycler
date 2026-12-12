/**
 * Pure normalization/formatting for desktop host metrics (no React Native
 * imports, so it runs under the root Vitest suite). The React hook and native
 * accessor live in `./deviceMetrics`; this module is the tested core. Mirrors
 * the Android shape in `apps/mobile/src/deviceMetrics.ts`.
 */

export interface DesktopDeviceMetrics {
  available: boolean;
  totalMemBytes: number | null;
  availMemBytes: number | null;
  memUsedFraction: number | null;
  cpuPercent: number | null;
  /** Measured receive rate in Mbps from counter deltas; null until 2+ samples. */
  rxMbps: number | null;
  txMbps: number | null;
  uptimeMs: number | null;
  updatedAt: number | null;
}

export interface NativeMetricsMap {
  totalMemBytes?: number;
  availMemBytes?: number;
  cpuPercent?: number;
  rxBytes?: number;
  txBytes?: number;
  uptimeMs?: number;
}

export interface CounterSample {
  rxBytes: number;
  txBytes: number;
  at: number;
}

function rateMbps(now: number, then: number, deltaBytes: number): number | null {
  if (now <= then || deltaBytes < 0) {
    return null;
  }
  return ((deltaBytes * 8) / ((now - then) / 1000)) * 1e-6;
}

/** Pure normalization of one native sample; nulls stay null (never invented). */
export function normalizeDesktopMetrics(
  raw: NativeMetricsMap,
  previous: CounterSample | null,
  now: number,
): DesktopDeviceMetrics {
  const total = typeof raw.totalMemBytes === 'number' ? raw.totalMemBytes : null;
  const avail = typeof raw.availMemBytes === 'number' ? raw.availMemBytes : null;
  const cpu =
    typeof raw.cpuPercent === 'number' && Number.isFinite(raw.cpuPercent)
      ? Math.min(100, Math.max(0, raw.cpuPercent))
      : null;

  const rxMbps =
    previous !== null && typeof raw.rxBytes === 'number'
      ? rateMbps(now, previous.at, raw.rxBytes - previous.rxBytes)
      : null;
  const txMbps =
    previous !== null && typeof raw.txBytes === 'number'
      ? rateMbps(now, previous.at, raw.txBytes - previous.txBytes)
      : null;

  const hasAny =
    total !== null || avail !== null || cpu !== null || typeof raw.uptimeMs === 'number';

  return {
    available: hasAny,
    totalMemBytes: total,
    availMemBytes: avail,
    memUsedFraction:
      total !== null && avail !== null && total > 0
        ? Math.min(1, Math.max(0, 1 - avail / total))
        : null,
    cpuPercent: cpu,
    rxMbps,
    txMbps,
    uptimeMs: typeof raw.uptimeMs === 'number' ? raw.uptimeMs : null,
    updatedAt: now,
  };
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

/** "used / total" RAM line; each unknown side renders as an em dash. */
export function formatRamLine(
  availMemBytes: number | null,
  totalMemBytes: number | null,
): string {
  const used =
    availMemBytes !== null && totalMemBytes !== null ? totalMemBytes - availMemBytes : null;
  return `${formatBytes(used)} / ${formatBytes(totalMemBytes)}`;
}
