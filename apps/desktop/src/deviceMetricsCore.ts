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

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Pure normalization of one native sample; nulls stay null (never invented). */
export function normalizeDesktopMetrics(
  raw: NativeMetricsMap,
  previous: CounterSample | null,
  now: number,
): DesktopDeviceMetrics {
  const total = finiteOrNull(raw.totalMemBytes);
  const avail = finiteOrNull(raw.availMemBytes);
  const cpuRaw = finiteOrNull(raw.cpuPercent);
  const cpu = cpuRaw !== null ? Math.min(100, Math.max(0, cpuRaw)) : null;
  const rxBytes = finiteOrNull(raw.rxBytes);
  const txBytes = finiteOrNull(raw.txBytes);
  const uptimeMs = finiteOrNull(raw.uptimeMs);

  const rxMbps =
    previous !== null && rxBytes !== null
      ? rateMbps(now, previous.at, rxBytes - previous.rxBytes)
      : null;
  const txMbps =
    previous !== null && txBytes !== null
      ? rateMbps(now, previous.at, txBytes - previous.txBytes)
      : null;

  const hasAny = total !== null || avail !== null || cpu !== null || uptimeMs !== null;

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
    uptimeMs,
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
