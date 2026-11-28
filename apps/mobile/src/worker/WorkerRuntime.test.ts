import { describe, expect, it } from 'vitest';
import { MockNativeEngine } from '@ai-upcycler/native-engine';
import type { ChatChunk, WorkerHeartbeat } from '@ai-upcycler/protocol';
import {
  createWorkerRuntimeState,
  receiveLayers,
  releaseLayers,
  reportWorkerTelemetry,
  runForward,
  type WorkerDeviceInfo,
  type WorkerMasterTransport,
} from './WorkerRuntime';

const now = new Date('2026-11-28T12:00:00.000Z');
const device: WorkerDeviceInfo = {
  deviceId: 'worker-1',
  name: 'Synthetic Phone',
  bandwidthMbps: 100,
};
const plan = {
  modelId: 'gemma-3-4b-q4',
  totalLayers: 4,
  assignments: [
    { deviceId: 'worker-1', startLayer: 0, endLayer: 2, bytes: 500 },
    { deviceId: 'worker-2', startLayer: 2, endLayer: 4, bytes: 500 },
  ],
};

function makeTransport(): WorkerMasterTransport & {
  chunks: ChatChunk[];
  heartbeats: WorkerHeartbeat[];
} {
  return {
    chunks: [],
    heartbeats: [],
    async publishChunk(chunk: ChatChunk): Promise<void> {
      this.chunks.push(chunk);
    },
    async publishHeartbeat(heartbeat: WorkerHeartbeat): Promise<void> {
      this.heartbeats.push(heartbeat);
    },
  };
}

async function loadedEngine(): Promise<{
  engine: MockNativeEngine;
  state: ReturnType<typeof createWorkerRuntimeState>;
}> {
  const engine = new MockNativeEngine();
  const result = await receiveLayers(
    engine,
    createWorkerRuntimeState(),
    plan,
    'D:/models/gemma-3-4b-q4.gguf',
    device.deviceId,
    now,
  );
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error('fixture load failed');
  }
  return { engine, state: result.state };
}

describe('receiveLayers', () => {
  it('loads the GGUF then places only this worker’s assigned layers', async () => {
    const engine = new MockNativeEngine();
    const result = await receiveLayers(
      engine,
      createWorkerRuntimeState(),
      plan,
      'D:/models/gemma-3-4b-q4.gguf',
      device.deviceId,
      now,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.assignment).toEqual(plan.assignments[0]);
    expect(result.state.plan).toEqual(plan);
    expect(engine.commands.map((command) => command.kind)).toEqual(['load', 'placeLayers']);
    expect(engine.commands[1]).toEqual({
      kind: 'placeLayers',
      plan: { ...plan, assignments: [plan.assignments[0]] },
    });
  });

  it('rejects a plan with no assignment for this worker', async () => {
    const engine = new MockNativeEngine();
    const result = await receiveLayers(
      engine,
      createWorkerRuntimeState(),
      plan,
      'D:/models/gemma-3-4b-q4.gguf',
      'worker-9',
      now,
    );

    expect(result).toMatchObject({ ok: false, code: 'invalid_plan' });
    expect(engine.commands).toEqual([]);
  });

  it('rejects a malformed plan without calling the engine', async () => {
    const engine = new MockNativeEngine();
    const result = await receiveLayers(
      engine,
      createWorkerRuntimeState(),
      { modelId: 'x', totalLayers: 1 },
      'D:/models/x.gguf',
      device.deviceId,
      now,
    );

    expect(result).toMatchObject({ ok: false, code: 'invalid_plan' });
    expect(engine.commands).toEqual([]);
  });
});

describe('runForward', () => {
  it('publishes each returned token as a chunk attributed to this worker', async () => {
    const { engine, state } = await loadedEngine();
    const transport = makeTransport();
    const result = await runForward(engine, state, transport, device, {
      requestId: 'request-1',
      prompt: 'hello',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.output).toEqual({
      requestId: 'request-1',
      token: 'synthetic-token',
      final: true,
    });
    expect(transport.chunks).toEqual([
      { requestId: 'request-1', deviceId: 'worker-1', token: 'synthetic-token', final: true },
    ]);
    expect(engine.commands.map((command) => command.kind)).toEqual([
      'load',
      'placeLayers',
      'forward',
    ]);
  });

  it('refuses to forward before layers are loaded', async () => {
    const engine = new MockNativeEngine();
    const transport = makeTransport();
    const result = await runForward(engine, createWorkerRuntimeState(), transport, device, {
      requestId: 'request-2',
      prompt: 'hello',
    });

    expect(result).toMatchObject({ ok: false, code: 'not_loaded' });
    expect(engine.commands).toEqual([]);
    expect(transport.chunks).toEqual([]);
  });

  it('reports transport failure without exposing exception text', async () => {
    const { engine, state } = await loadedEngine();
    const transport = makeTransport();
    transport.publishChunk = async (): Promise<void> => {
      throw new Error('SECRET_CHANNEL_DETAIL');
    };
    const result = await runForward(engine, state, transport, device, {
      requestId: 'request-3',
      prompt: 'hello',
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.code).toBe('transport_failed');
    expect(result.message).not.toContain('SECRET_CHANNEL_DETAIL');
  });
});

describe('reportWorkerTelemetry', () => {
  it('merges engine RAM with device bandwidth and publishes a worker heartbeat', async () => {
    const { engine, state } = await loadedEngine();
    const transport = makeTransport();
    const result = await reportWorkerTelemetry(engine, state, transport, device, now);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.heartbeat).toEqual({
      deviceId: 'worker-1',
      name: 'Synthetic Phone',
      role: 'worker',
      ramBytes: 500,
      bandwidthMbps: 100,
      observedAt: now.toISOString(),
    });
    expect(transport.heartbeats).toEqual([result.heartbeat]);
  });

  it('reports an unloaded engine with zero RAM instead of inventing a model', async () => {
    const transport = makeTransport();
    const result = await reportWorkerTelemetry(
      new MockNativeEngine(),
      createWorkerRuntimeState(),
      transport,
      device,
      now,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.heartbeat.ramBytes).toBe(0);
  });
});

describe('releaseLayers', () => {
  it('unloads deterministically and clears the split state', async () => {
    const { engine, state } = await loadedEngine();
    const result = await releaseLayers(engine, state);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.state).toEqual(createWorkerRuntimeState());
    expect(engine.commands.map((command) => command.kind)).toEqual([
      'load',
      'placeLayers',
      'unload',
    ]);
  });

  it('is a safe no-op when nothing is loaded', async () => {
    const engine = new MockNativeEngine();
    expect((await releaseLayers(engine, createWorkerRuntimeState())).ok).toBe(true);
    expect(engine.commands).toEqual([]);
  });
});
