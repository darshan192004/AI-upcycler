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
  deviceId: 'worker-win',
  name: 'Synthetic Desktop',
  bandwidthMbps: 250,
};
const plan = {
  modelId: 'gemma-3-4b-q4',
  totalLayers: 4,
  assignments: [
    { deviceId: 'worker-win', startLayer: 2, endLayer: 4, bytes: 600 },
    { deviceId: 'worker-phone', startLayer: 0, endLayer: 2, bytes: 400 },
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

async function loaded(): Promise<{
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

  it('rejects a plan with no assignment for this worker without touching the engine', async () => {
    const engine = new MockNativeEngine();
    const result = await receiveLayers(
      engine,
      createWorkerRuntimeState(),
      plan,
      'D:/models/gemma-3-4b-q4.gguf',
      'worker-absent',
      now,
    );

    expect(result).toMatchObject({ ok: false, code: 'invalid_plan' });
    expect(engine.commands).toEqual([]);
  });
});

describe('runForward', () => {
  it('publishes ordered output as chunks attributed to this worker', async () => {
    const { engine, state } = await loaded();
    const transport = makeTransport();
    const result = await runForward(engine, state, transport, device, {
      requestId: 'win-request',
      prompt: 'hello',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.output).toEqual({
      requestId: 'win-request',
      token: 'synthetic-token',
      final: true,
    });
    expect(transport.chunks).toEqual([
      { requestId: 'win-request', deviceId: 'worker-win', token: 'synthetic-token', final: true },
    ]);
  });

  it('refuses to forward before layers are loaded', async () => {
    const engine = new MockNativeEngine();
    const result = await runForward(
      engine,
      createWorkerRuntimeState(),
      makeTransport(),
      device,
      { requestId: 'r', prompt: 'hello' },
    );
    expect(result).toMatchObject({ ok: false, code: 'not_loaded' });
    expect(engine.commands).toEqual([]);
  });

  it('reports transport failure without leaking exception text', async () => {
    const { engine, state } = await loaded();
    const transport = makeTransport();
    transport.publishChunk = async (): Promise<void> => {
      throw new Error('SECRET_WINDOWS_DETAIL');
    };
    const result = await runForward(engine, state, transport, device, {
      requestId: 'r',
      prompt: 'hello',
    });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.code).toBe('transport_failed');
    expect(result.message).not.toContain('SECRET_WINDOWS_DETAIL');
  });
});

describe('reportWorkerTelemetry', () => {
  it('merges engine RAM with device bandwidth into a worker heartbeat', async () => {
    const { engine, state } = await loaded();
    const transport = makeTransport();
    const result = await reportWorkerTelemetry(engine, state, transport, device, now);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.heartbeat).toEqual({
      deviceId: 'worker-win',
      name: 'Synthetic Desktop',
      role: 'worker',
      ramBytes: 600,
      bandwidthMbps: 250,
      observedAt: now.toISOString(),
    });
    expect(transport.heartbeats).toEqual([result.heartbeat]);
  });
});

describe('releaseLayers', () => {
  it('unloads deterministically and clears state', async () => {
    const { engine, state } = await loaded();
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
});
