import { describe, expect, it } from 'vitest';
import { MockNativeEngine } from '@ai-upcycler/native-engine';
import type { ChatChunk, WorkerHeartbeat } from '@ai-upcycler/protocol';
import { WorkerService, type WorkerDeviceInfo, type WorkerMasterTransport } from './WorkerService';

const device: WorkerDeviceInfo = {
  deviceId: 'worker-1',
  name: 'Synthetic Phone',
  bandwidthMbps: 80,
};
const plan = {
  modelId: 'gemma-3-4b-q4',
  totalLayers: 2,
  assignments: [{ deviceId: 'worker-1', startLayer: 0, endLayer: 2, bytes: 300 }],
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

describe('WorkerService', () => {
  it('holds a loaded split across forwards, telemetry, and unload in order', async () => {
    const engine = new MockNativeEngine();
    const transport = makeTransport();
    const service = new WorkerService({ engine, transport, device, modelPath: 'D:/m.gguf' });

    expect((await service.onLayerPlan(plan)).ok).toBe(true);
    expect((await service.onForwardRequest({ requestId: 'r1', prompt: 'hi' })).ok).toBe(true);
    expect((await service.onTelemetryRequest(new Date('2026-11-28T12:00:00.000Z'))).ok).toBe(true);
    expect((await service.onUnload()).ok).toBe(true);

    expect(engine.commands.map((command) => command.kind)).toEqual([
      'load',
      'placeLayers',
      'forward',
      'telemetry',
      'unload',
    ]);
    expect(transport.chunks).toHaveLength(1);
    expect(transport.heartbeats).toHaveLength(1);
    expect(service.getState()).toEqual({ plan: null, modelPath: null });
  });

  it('refuses forward and telemetry-safe state before a plan is applied', async () => {
    const engine = new MockNativeEngine();
    const transport = makeTransport();
    const service = new WorkerService({ engine, transport, device, modelPath: 'D:/m.gguf' });

    const forward = await service.onForwardRequest({ requestId: 'r2', prompt: 'hi' });
    expect(forward).toMatchObject({ ok: false, code: 'not_loaded' });

    // Telemetry is safe before load: it reports zero RAM without a model.
    const telemetry = await service.onTelemetryRequest(new Date('2026-11-28T12:00:00.000Z'));
    expect(telemetry.ok).toBe(true);
    if (telemetry.ok) {
      expect(telemetry.heartbeat.ramBytes).toBe(0);
    }
    expect(engine.commands.map((command) => command.kind)).toEqual(['telemetry']);
  });
});
