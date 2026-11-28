import type { ChatChunk, PlacementPlan } from '@ai-upcycler/protocol';
import { describe, expect, it } from 'vitest';
import {
  createWorkerRuntimeState,
  receiveLayers,
  releaseLayers,
  runForward,
  type WorkerMasterTransport,
} from '../../../apps/desktop/src/worker/WorkerRuntime';
import {
  createWorkerRuntimeState as createMobileWorkerRuntimeState,
  receiveLayers as receiveMobileLayers,
  releaseLayers as releaseMobileLayers,
  runForward as runMobileForward,
} from '../../../apps/mobile/src/worker/WorkerRuntime';
import { createClusterState, registerDevice } from './deviceState';
import {
  buildSplitSummary,
  streamGeneration,
  type GenerationState,
} from './generation';
import {
  loadModel,
  registerModel,
  unloadModel,
  type ModelCatalogState,
} from './modelCatalog';

/**
 * Device-free integration of the layer-sharding contract. It drives the real
 * planner, catalog, both worker runtimes and generation state with mock native
 * engines. A mock forward pass is not a real GGUF inference or a LAN stream.
 */

const now = new Date('2026-11-29T13:00:00.000Z');
const requestId = 'shard-request-1';

type EngineCommand =
  | { kind: 'load'; modelPath: string }
  | { kind: 'placeLayers'; plan: PlacementPlan }
  | { kind: 'telemetry' }
  | { kind: 'forward'; requestId: string }
  | { kind: 'unload' };

/**
 * Structural stand-in for NativeEngine. Keeping it local avoids adding a new
 * cross-package dependency just for a test.
 */
class ShardEngine {
  readonly commands: EngineCommand[] = [];
  private modelId: string | null = null;
  private assignedLayers = 0;
  private ramBytes = 0;

  constructor(
    private readonly token: string,
    private readonly isFinal: boolean,
  ) {}

  async load(modelPath: string): Promise<void> {
    this.commands.push({ kind: 'load', modelPath });
    this.modelId = modelPath.split('/').pop()?.replace(/\.gguf$/i, '') ?? modelPath;
  }

  async placeLayers(plan: PlacementPlan): Promise<void> {
    this.commands.push({ kind: 'placeLayers', plan });
    this.modelId = plan.modelId;
    this.assignedLayers = plan.assignments.reduce(
      (total, assignment) => total + Math.max(0, assignment.endLayer - assignment.startLayer),
      0,
    );
    this.ramBytes = plan.assignments.reduce((total, assignment) => total + assignment.bytes, 0);
  }

  async forward(input: { requestId: string; prompt: string }): Promise<{
    requestId: string;
    token: string;
    final: boolean;
  }> {
    this.commands.push({ kind: 'forward', requestId: input.requestId });
    return { requestId: input.requestId, token: this.token, final: this.isFinal };
  }

  async unload(): Promise<void> {
    this.commands.push({ kind: 'unload' });
    this.modelId = null;
    this.assignedLayers = 0;
    this.ramBytes = 0;
  }

  async telemetry(now: Date = new Date()): Promise<{
    modelId: string | null;
    assignedLayers: number;
    ramBytes: number;
    observedAt: string;
  }> {
    this.commands.push({ kind: 'telemetry' });
    return {
      modelId: this.modelId,
      assignedLayers: this.assignedLayers,
      ramBytes: this.ramBytes,
      observedAt: now.toISOString(),
    };
  }
}

type ChunkQueue = WorkerMasterTransport &
  AsyncIterable<ChatChunk> & {
    close(): void;
  };

function createChunkQueue(): ChunkQueue {
  const pending: ChatChunk[] = [];
  let closed = false;
  let wake: (() => void) | null = null;

  return {
    publishChunk: async (chunk: ChatChunk): Promise<void> => {
      pending.push(chunk);
      wake?.();
      wake = null;
    },
    publishHeartbeat: async (): Promise<void> => {},
    close: (): void => {
      closed = true;
      wake?.();
      wake = null;
    },
    [Symbol.asyncIterator](): AsyncIterator<ChatChunk> {
      return {
        async next(): Promise<IteratorResult<ChatChunk>> {
          while (pending.length === 0 && !closed) {
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
          }
          const chunk = pending.shift();
          return chunk === undefined
            ? { value: undefined, done: true }
            : { value: chunk, done: false };
        },
      };
    },
  };
}

describe('layer sharding flow — two workers, one GGUF', () => {
  it('splits by layer, streams from both devices, then unloads both', async () => {
    let cluster = createClusterState();
    for (const device of [
      {
        deviceId: 'phone-1',
        name: 'Phone',
        role: 'worker' as const,
        health: 'healthy' as const,
        ramBytes: 3_000_000_000,
        bandwidthMbps: 300,
        sessionId: 'qr-session',
        observedAt: now.toISOString(),
      },
      {
        deviceId: 'desktop-1',
        name: 'Laptop',
        role: 'worker' as const,
        health: 'healthy' as const,
        ramBytes: 6_000_000_000,
        bandwidthMbps: 800,
        sessionId: 'otp-session',
        observedAt: now.toISOString(),
      },
    ]) {
      const registered = registerDevice(cluster, device, now);
      expect(registered.ok).toBe(true);
      if (!registered.ok) {
        throw new Error(registered.message);
      }
      cluster = registered.state;
    }

    let catalog: ModelCatalogState = { models: [], activePlan: null };
    const added = registerModel(catalog, {
      modelId: 'demo-gguf',
      name: 'Demo GGUF',
      path: 'D:/ai-upcycler/models/demo.gguf',
      bytes: 1_200_000_000,
      totalLayers: 12,
      ownerDeviceId: 'master-1',
    }, now);
    expect(added.ok).toBe(true);
    if (!added.ok) {
      throw new Error(added.message);
    }
    catalog = added.state;

    const loaded = loadModel({
      state: catalog,
      cluster,
      modelId: 'demo-gguf',
      masterDeviceId: 'master-1',
    });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) {
      throw new Error(loaded.message);
    }
    const { plan, commands } = loaded;

    expect(plan.assignments).toHaveLength(2);
    expect(plan.assignments.map((assignment) => assignment.deviceId)).toEqual([
      'phone-1',
      'desktop-1',
    ]);
    expect(plan.assignments[0]?.startLayer).toBe(0);
    expect(plan.assignments[0]?.endLayer).toBe(plan.assignments[1]?.startLayer);
    expect(plan.assignments[1]?.endLayer).toBe(plan.totalLayers);
    expect(plan.unallocatedBytes).toBe(0);
    expect(commands).toMatchObject(
      plan.assignments.map((assignment) => ({
        type: 'load_layers',
        deviceId: assignment.deviceId,
        modelId: 'demo-gguf',
        startLayer: assignment.startLayer,
        endLayer: assignment.endLayer,
        bytes: assignment.bytes,
      })),
    );

    const phoneEngine = new ShardEngine('A', false);
    const desktopEngine = new ShardEngine('B', true);
    const phoneLoad = await receiveMobileLayers(
      phoneEngine,
      createMobileWorkerRuntimeState(),
      plan,
      'D:/ai-upcycler/models/demo.gguf',
      'phone-1',
      now,
    );
    const desktopLoad = await receiveLayers(
      desktopEngine,
      createWorkerRuntimeState(),
      plan,
      'D:/ai-upcycler/models/demo.gguf',
      'desktop-1',
      now,
    );
    expect(phoneLoad.ok).toBe(true);
    expect(desktopLoad.ok).toBe(true);
    if (!phoneLoad.ok || !desktopLoad.ok) {
      throw new Error('worker could not receive its assigned layers');
    }
    expect(phoneLoad.assignment).toEqual(plan.assignments[0]);
    expect(desktopLoad.assignment).toEqual(plan.assignments[1]);

    const phonePlacement = phoneEngine.commands.find((command) => command.kind === 'placeLayers');
    const desktopPlacement = desktopEngine.commands.find((command) => command.kind === 'placeLayers');
    expect(phonePlacement).toMatchObject({
      kind: 'placeLayers',
      plan: { assignments: [plan.assignments[0]] },
    });
    expect(desktopPlacement).toMatchObject({
      kind: 'placeLayers',
      plan: { assignments: [plan.assignments[1]] },
    });
    expect((await phoneEngine.telemetry(now)).assignedLayers).toBe(
      (plan.assignments[0]?.endLayer ?? 0) - (plan.assignments[0]?.startLayer ?? 0),
    );
    expect((await desktopEngine.telemetry(now)).assignedLayers).toBe(
      (plan.assignments[1]?.endLayer ?? 0) - (plan.assignments[1]?.startLayer ?? 0),
    );

    const queue = createChunkQueue();
    const delivered: ChatChunk[] = [];
    let firstChunk: (() => void) | null = null;
    const firstDelivery = new Promise<void>((resolve) => {
      firstChunk = resolve;
    });
    const streamed: Promise<GenerationState> = streamGeneration({
      requestId,
      chunks: queue,
      onChunk: (chunk: ChatChunk): void => {
        delivered.push(chunk);
        if (delivered.length === 1) {
          firstChunk?.();
        }
      },
    });

    const forwardInput = { requestId, prompt: 'Describe the image.' };
    const phoneForward = await runMobileForward(
      phoneEngine,
      phoneLoad.state,
      queue,
      { deviceId: 'phone-1', name: 'Phone', bandwidthMbps: 300 },
      forwardInput,
    );
    expect(phoneForward.ok).toBe(true);
    await firstDelivery;
    expect(delivered).toHaveLength(1);

    const desktopForward = await runForward(
      desktopEngine,
      desktopLoad.state,
      queue,
      { deviceId: 'desktop-1', name: 'Laptop', bandwidthMbps: 800 },
      forwardInput,
    );
    expect(desktopForward.ok).toBe(true);
    queue.close();

    const finalState = await streamed;
    expect(finalState).toMatchObject({
      status: 'complete',
      requestId: null,
      transcript: 'AB',
      contributors: ['phone-1', 'desktop-1'],
      error: null,
    });
    expect(buildSplitSummary(plan)).toEqual([
      {
        deviceId: 'phone-1',
        layerRange: `${plan.assignments[0]?.startLayer}-${plan.assignments[0]?.endLayer}`,
        bytes: plan.assignments[0]?.bytes,
      },
      {
        deviceId: 'desktop-1',
        layerRange: `${plan.assignments[1]?.startLayer}-${plan.assignments[1]?.endLayer}`,
        bytes: plan.assignments[1]?.bytes,
      },
    ]);

    const unloaded = unloadModel(loaded.state);
    expect(unloaded.ok).toBe(true);
    if (!unloaded.ok) {
      throw new Error(unloaded.message);
    }
    expect(unloaded.commands).toMatchObject([
      { type: 'unload_layers', deviceId: 'phone-1', modelId: 'demo-gguf' },
      { type: 'unload_layers', deviceId: 'desktop-1', modelId: 'demo-gguf' },
    ]);
    expect((await releaseMobileLayers(phoneEngine, phoneLoad.state)).ok).toBe(true);
    expect((await releaseLayers(desktopEngine, desktopLoad.state)).ok).toBe(true);
    expect((await phoneEngine.telemetry(now)).assignedLayers).toBe(0);
    expect((await desktopEngine.telemetry(now)).assignedLayers).toBe(0);
  });
});
