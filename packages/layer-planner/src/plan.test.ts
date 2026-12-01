import { describe, expect, it } from 'vitest';
import { LayerPlannerError, planLayers } from './plan';

const workers = [
  { deviceId: 'phone-1', ramBytes: 4_000_000_000, bandwidthMbps: 80 },
  { deviceId: 'pc-1', ramBytes: 8_000_000_000, bandwidthMbps: 200 },
];

describe('planLayers', () => {
  it('sums allocations to the requested model size', () => {
    const result = planLayers({
      modelId: 'gemma-3-4b-q4',
      modelBytes: 3_000_000_000,
      totalLayers: 16,
      workers,
      reservedRamBytes: 500_000_000,
    });
    const assigned = result.assignments.reduce((sum, item) => sum + item.bytes, 0);
    expect(assigned).toBe(3_000_000_000);
    expect(result.unallocatedBytes).toBe(0);
    expect(result.assignments.at(-1)?.endLayer).toBe(16);
  });

  it('gives faster devices more bytes and stays deterministic', () => {
    const input = {
      modelId: 'gemma-3-4b-q4',
      modelBytes: 3_000_000_000,
      totalLayers: 16,
      workers,
    };
    const first = planLayers(input);
    const second = planLayers(input);
    expect(first).toEqual(second);
    expect(first.assignments[1]?.bytes).toBeGreaterThan(first.assignments[0]!.bytes);
  });

  it('rejects insufficient capacity and invalid input', () => {
    expect(() =>
      planLayers({ modelId: 'm', modelBytes: 100, totalLayers: 2, workers: [] }),
    ).toThrow(LayerPlannerError);
    expect(() =>
      planLayers({ modelId: 'm', modelBytes: 0, totalLayers: 2, workers }),
    ).toThrow('positive');
  });
});

describe('planLayers capacity and range invariants', () => {
  it('omits zero-byte workers and keeps every range within the model', () => {
    const result = planLayers({
      modelId: 'm',
      modelBytes: 1_000,
      totalLayers: 8,
      workers: [
        { deviceId: 'phone-1', ramBytes: 4_000, bandwidthMbps: 80 },
        { deviceId: 'pc-1', ramBytes: 8_000, bandwidthMbps: 200 },
        { deviceId: 'idle-1', ramBytes: 0, bandwidthMbps: 1 },
      ],
    });
    expect(result.assignments.map((item) => item.deviceId)).not.toContain('idle-1');
    expect(result.assignments.reduce((sum, item) => sum + item.bytes, 0)).toBe(1_000);
    for (const assignment of result.assignments) {
      expect(assignment.startLayer).toBeGreaterThanOrEqual(0);
      expect(assignment.endLayer).toBeLessThanOrEqual(8);
      expect(assignment.endLayer).toBeGreaterThan(assignment.startLayer);
    }
    expect(result.assignments[0]!.endLayer).toBe(result.assignments[1]!.startLayer);
    expect(result.assignments.at(-1)!.endLayer).toBe(8);
  });

  it('merges workers so every layer range is non-empty when workers outnumber layers', () => {
    const result = planLayers({
      modelId: 'm',
      modelBytes: 900,
      totalLayers: 2,
      workers: [
        { deviceId: 'a', ramBytes: 600, bandwidthMbps: 10 },
        { deviceId: 'b', ramBytes: 600, bandwidthMbps: 10 },
        { deviceId: 'c', ramBytes: 600, bandwidthMbps: 10 },
      ],
    });
    expect(result.assignments).toHaveLength(2);
    expect(result.assignments.reduce((sum, item) => sum + item.bytes, 0)).toBe(900);
    for (const assignment of result.assignments) {
      expect(assignment.endLayer).toBeGreaterThan(assignment.startLayer);
      expect(assignment.endLayer).toBeLessThanOrEqual(2);
    }
    expect(result.assignments[0]!.endLayer).toBe(result.assignments[1]!.startLayer);
  });

  it('rejects negative reserve and malformed worker capacity with invalid_input', () => {
    expect(() =>
      planLayers({
        modelId: 'm',
        modelBytes: 100,
        totalLayers: 2,
        workers,
        reservedRamBytes: -1,
      }),
    ).toThrowError(expect.objectContaining({ code: 'invalid_input' }));
    expect(() =>
      planLayers({
        modelId: 'm',
        modelBytes: 100,
        totalLayers: 2,
        workers: [{ deviceId: '', ramBytes: 100, bandwidthMbps: 10 }],
      }),
    ).toThrowError(expect.objectContaining({ code: 'invalid_input' }));
    expect(() =>
      planLayers({
        modelId: 'm',
        modelBytes: 100,
        totalLayers: 2,
        workers: [{ deviceId: 'bad-ram', ramBytes: -1, bandwidthMbps: 10 }],
      }),
    ).toThrowError(expect.objectContaining({ code: 'invalid_input' }));
    expect(() =>
      planLayers({
        modelId: 'm',
        modelBytes: 100,
        totalLayers: 2,
        workers: [{ deviceId: 'bad-bw', ramBytes: 100, bandwidthMbps: Number.NaN }],
      }),
    ).toThrowError(expect.objectContaining({ code: 'invalid_input' }));
  });

  it('reports insufficient capacity with an explicit error code', () => {
    expect(() =>
      planLayers({ modelId: 'm', modelBytes: 100, totalLayers: 2, workers: [] }),
    ).toThrowError(expect.objectContaining({ code: 'insufficient_capacity' }));
  });

  it('gives a higher-bandwidth worker more bytes when RAM is equal', () => {
    const result = planLayers({
      modelId: 'm',
      modelBytes: 1_000,
      totalLayers: 8,
      workers: [
        { deviceId: 'slow', ramBytes: 8_000, bandwidthMbps: 20 },
        { deviceId: 'fast', ramBytes: 8_000, bandwidthMbps: 200 },
      ],
    });
    expect(result.assignments[1]!.bytes).toBeGreaterThan(result.assignments[0]!.bytes);
    expect(result).toEqual(
      planLayers({
        modelId: 'm',
        modelBytes: 1_000,
        totalLayers: 8,
        workers: [
          { deviceId: 'slow', ramBytes: 8_000, bandwidthMbps: 20 },
          { deviceId: 'fast', ramBytes: 8_000, bandwidthMbps: 200 },
        ],
      }),
    );
  });
});
