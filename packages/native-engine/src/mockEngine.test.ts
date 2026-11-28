import { describe, expect, it } from 'vitest';
import { MockNativeEngine } from './mockEngine';

const now = new Date('2026-11-28T12:00:00.000Z');

const plan = {
  modelId: 'gemma-3-4b-q4',
  totalLayers: 8,
  // Layer ranges are half-open, matching the planner: [start, end).
  assignments: [
    { deviceId: 'phone-1', startLayer: 0, endLayer: 4, bytes: 100 },
    { deviceId: 'desktop-1', startLayer: 4, endLayer: 8, bytes: 200 },
  ],
};

describe('mock native engine', () => {
  it('emits layer placement commands in order', async () => {
    const engine = new MockNativeEngine();
    await engine.load('D:/models/gemma-3-4b-q4.gguf');
    await engine.placeLayers(plan);
    const output = await engine.forward({ requestId: 'r1', prompt: 'hello' });
    await engine.unload();

    expect(engine.commands.map((command) => command.kind)).toEqual([
      'load',
      'placeLayers',
      'forward',
      'unload',
    ]);
    expect(output.final).toBe(true);
  });

  it('keeps the exact layer plan payload on the placement command', async () => {
    const engine = new MockNativeEngine();
    await engine.placeLayers(plan);

    expect(engine.commands[0]).toEqual({ kind: 'placeLayers', plan });
  });

  it('emits telemetry in command order after the layers are placed', async () => {
    const engine = new MockNativeEngine();
    await engine.load('D:/models/gemma-3-4b-q4.gguf');
    await engine.placeLayers(plan);
    const telemetry = await engine.telemetry(now);
    const output = await engine.forward({ requestId: 'r2', prompt: 'hello' });
    await engine.unload();

    expect(engine.commands.map((command) => command.kind)).toEqual([
      'load',
      'placeLayers',
      'telemetry',
      'forward',
      'unload',
    ]);
    expect(telemetry).toEqual({
      modelId: 'gemma-3-4b-q4',
      assignedLayers: 8,
      ramBytes: 300,
      observedAt: now.toISOString(),
    });
    expect(output.requestId).toBe('r2');
  });

  it('counts half-open layer ranges without an off-by-one', async () => {
    const engine = new MockNativeEngine();
    await engine.placeLayers({
      modelId: 'gemma-3-4b-q4',
      totalLayers: 2,
      assignments: [{ deviceId: 'phone-1', startLayer: 0, endLayer: 2, bytes: 100 }],
    });

    expect(await engine.telemetry(now)).toMatchObject({ assignedLayers: 2, ramBytes: 100 });
  });

  it('reports an unloaded engine without inventing a model or layer count', async () => {
    const engine = new MockNativeEngine();
    expect(await engine.telemetry(now)).toEqual({
      modelId: null,
      assignedLayers: 0,
      ramBytes: 0,
      observedAt: now.toISOString(),
    });
  });

  it('clears telemetry state on unload', async () => {
    const engine = new MockNativeEngine();
    await engine.load('D:/models/gemma-3-4b-q4.gguf');
    await engine.placeLayers(plan);
    await engine.unload();

    expect(await engine.telemetry(now)).toEqual({
      modelId: null,
      assignedLayers: 0,
      ramBytes: 0,
      observedAt: now.toISOString(),
    });
    expect(engine.commands.map((command) => command.kind)).toEqual([
      'load',
      'placeLayers',
      'unload',
      'telemetry',
    ]);
  });

  it('returns one forward per request with a deterministic synthetic token', async () => {
    const engine = new MockNativeEngine();
    const first = await engine.forward({ requestId: 'a', prompt: 'one' });
    const second = await engine.forward({ requestId: 'b', prompt: 'two' });

    expect([first, second]).toEqual([
      { requestId: 'a', token: 'synthetic-token', final: true },
      { requestId: 'b', token: 'synthetic-token', final: true },
    ]);
  });
});
