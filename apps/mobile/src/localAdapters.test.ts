import { describe, expect, it } from 'vitest';
import { parseChatChunk, type PlacementPlan } from '@ai-upcycler/protocol';
import {
  createLocalDemoChunks,
  createLocalImageGenerator,
  createLocalRuntimeController,
  LOCAL_REQUEST_ID,
} from './localAdapters';

const plan: PlacementPlan = {
  modelId: 'demo-model',
  totalLayers: 4,
  assignments: [
    { deviceId: 'device-a', startLayer: 0, endLayer: 2, bytes: 100 },
    { deviceId: 'device-b', startLayer: 2, endLayer: 4, bytes: 100 },
  ],
};

describe('mobile local demo adapters', () => {
  it('emits protocol-valid chunks attributed to plan devices', async () => {
    const chunks = [];
    for await (const chunk of createLocalDemoChunks(plan, LOCAL_REQUEST_ID)) {
      chunks.push(parseChatChunk(chunk));
    }

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.requestId === LOCAL_REQUEST_ID)).toBe(true);
    expect(new Set(chunks.map((chunk) => chunk.deviceId))).toEqual(
      new Set(['device-a', 'device-b']),
    );
    expect(chunks.at(-1)).toMatchObject({ final: true });
    expect(chunks.at(-1)?.token.length).toBeGreaterThan(0);
  });

  it('emits a valid stream when no plan is loaded', async () => {
    const chunks = [];
    for await (const chunk of createLocalDemoChunks(null, LOCAL_REQUEST_ID)) {
      chunks.push(parseChatChunk(chunk));
    }

    expect(chunks.at(-1)?.final).toBe(true);
    expect(chunks.length).toBeGreaterThan(1);
  });

  it('returns a mock image without requiring a stored provider key', async () => {
    const image: unknown = await createLocalImageGenerator()({ prompt: 'demo', size: '1024x1024' });

    expect(image).toMatchObject({ mimeType: 'image/png' });
    if (typeof image !== 'object' || image === null || !('base64' in image)) {
      throw new Error('local demo image result is not an object');
    }
    expect(typeof image.base64).toBe('string');
  });

  it('provides no-op runtime transitions for the local shell', async () => {
    const runtime = createLocalRuntimeController();

    await expect(runtime.unload('master')).resolves.toBeUndefined();
    await expect(runtime.restart('worker')).resolves.toBeUndefined();
  });
});
