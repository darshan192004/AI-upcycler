import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatRamLine,
  normalizeDesktopMetrics,
  type NativeMetricsMap,
} from './deviceMetricsCore';

const reno: NativeMetricsMap = {
  totalMemBytes: 34_359_738_368,
  availMemBytes: 17_179_869_184,
  cpuPercent: 23.4,
  rxBytes: 1_000_000,
  txBytes: 500_000,
  uptimeMs: 123_456,
};

describe('normalizeDesktopMetrics', () => {
  it('derives used fraction and marks the sample available', () => {
    const result = normalizeDesktopMetrics(reno, null, 10_000);
    expect(result.available).toBe(true);
    expect(result.totalMemBytes).toBe(34_359_738_368);
    expect(result.availMemBytes).toBe(17_179_869_184);
    expect(result.memUsedFraction).toBeCloseTo(0.5, 5);
    expect(result.cpuPercent).toBe(23.4);
    expect(result.updatedAt).toBe(10_000);
  });

  it('computes rx/tx Mbps from counter deltas against the previous sample', () => {
    const prev = { rxBytes: 0, txBytes: 0, at: 8_000 };
    const result = normalizeDesktopMetrics(reno, prev, 10_000);
    // 1_000_000 bytes over 2s = 4 Mbps; 500_000 over 2s = 2 Mbps.
    expect(result.rxMbps).toBeCloseTo(4, 5);
    expect(result.txMbps).toBeCloseTo(2, 5);
  });

  it('returns null rates on the first sample (no previous counters)', () => {
    const result = normalizeDesktopMetrics(reno, null, 10_000);
    expect(result.rxMbps).toBeNull();
    expect(result.txMbps).toBeNull();
  });

  it('clamps a bogus used fraction and nulls missing fields instead of inventing values', () => {
    const result = normalizeDesktopMetrics({ totalMemBytes: 100, availMemBytes: 250 }, null, 1);
    expect(result.memUsedFraction).toBe(0);
    expect(result.cpuPercent).toBeNull();
    expect(result.rxMbps).toBeNull();
  });

  it('is unavailable with all-null fields for an empty native map', () => {
    const result = normalizeDesktopMetrics({}, null, 1);
    expect(result.available).toBe(false);
    expect(result.totalMemBytes).toBeNull();
    expect(result.memUsedFraction).toBeNull();
  });
});

describe('formatRamLine', () => {
  it('renders used / total when both are known', () => {
    expect(formatRamLine(17_179_869_184, 34_359_738_368)).toBe('16.0 GB / 32.0 GB');
  });

  it('renders em dashes when memory is unknown', () => {
    expect(formatRamLine(null, null)).toBe('— / —');
    expect(formatRamLine(1024, null)).toBe('— / —');
  });
});

describe('formatBytes', () => {
  it('formats GB/MB/KB and an em dash for unknown values', () => {
    expect(formatBytes(34_359_738_368)).toBe('32.0 GB');
    expect(formatBytes(52_428_800)).toBe('50 MB');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(null)).toBe('—');
    expect(formatBytes(undefined)).toBe('—');
  });
});
