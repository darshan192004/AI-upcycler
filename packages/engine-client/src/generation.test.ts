import { describe, expect, it } from 'vitest';
import type { ChatChunk, PlacementPlan } from '@ai-upcycler/protocol';
import {
  buildSplitSummary,
  createGenerationState,
  failGeneration,
  startGeneration,
  stopGeneration,
  streamGeneration,
} from './generation';

const plan: PlacementPlan = {
  modelId: 'gemma-3-4b-q4',
  totalLayers: 4,
  assignments: [
    { deviceId: 'worker-1', startLayer: 0, endLayer: 2, bytes: 500 },
    { deviceId: 'worker-2', startLayer: 2, endLayer: 4, bytes: 500 },
  ],
};

function chunk(token: string, final = false, deviceId = 'worker-1'): ChatChunk {
  return { requestId: 'req-1', deviceId, token, final };
}

async function* chunksOf(...items: unknown[]): AsyncGenerator<unknown> {
  for (const item of items) {
    yield item;
  }
}

describe('buildSplitSummary', () => {
  it('returns one badge per assignment with its layer range and bytes', () => {
    expect(buildSplitSummary(plan)).toEqual([
      { deviceId: 'worker-1', layerRange: '0-2', bytes: 500 },
      { deviceId: 'worker-2', layerRange: '2-4', bytes: 500 },
    ]);
  });

  it('returns an empty summary when no plan is active', () => {
    expect(buildSplitSummary(null)).toEqual([]);
  });
});

describe('generation state transitions', () => {
  it('starts streaming from idle and clears all active state on stop', () => {
    const started = startGeneration('req-1');
    expect(started.status).toBe('streaming');
    expect(started.requestId).toBe('req-1');

    const stopped = stopGeneration(started);
    expect(stopped.status).toBe('stopped');
    expect(stopped.requestId).toBeNull();
    expect(stopped.error).toBeNull();
  });

  it('uses a fixed message on failure and never carries exception text', () => {
    const failed = failGeneration(startGeneration('req-1'));
    expect(failed.status).toBe('failed');
    expect(failed.requestId).toBeNull();
    expect(failed.error).toEqual({
      code: 'generation_failed',
      message: 'Generation failed. Try the request again.',
    });
    expect(JSON.stringify(failed)).not.toMatch(/SECRET|Bearer|sk-/);
  });

  it('createGenerationState is idle with no transcript or contributors', () => {
    expect(createGenerationState()).toEqual({
      status: 'idle',
      requestId: null,
      transcript: '',
      contributors: [],
      error: null,
    });
  });
});

describe('streamGeneration', () => {
  it('delivers each chunk to the sink before the source finishes', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let announceFirst: () => void = () => undefined;
    const firstDelivered = new Promise<void>((resolve) => {
      announceFirst = resolve;
    });
    const delivered: ChatChunk[] = [];

    async function* gated(): AsyncGenerator<unknown> {
      yield chunk('first');
      await gate;
      yield chunk('second', true, 'worker-2');
    }

    const stream = streamGeneration({
      requestId: 'req-1',
      chunks: gated(),
      onChunk: async (item: ChatChunk): Promise<void> => {
        delivered.push(item);
        announceFirst();
      },
    });

    await firstDelivered;
    expect(delivered.map((item) => item.token)).toEqual(['first']);

    release();
    const state = await stream;
    expect(state.status).toBe('complete');
    expect(state.transcript).toBe('firstsecond');
    expect(state.contributors).toEqual(['worker-1', 'worker-2']);
  });

  it('stops cleanly when a stop is requested between chunks', async () => {
    let stopped = false;
    const state = await streamGeneration({
      requestId: 'req-1',
      chunks: chunksOf(chunk('first'), chunk('second', true)),
      onChunk: async (): Promise<void> => {
        stopped = true;
      },
      isStopped: (): boolean => stopped,
    });

    expect(state.status).toBe('stopped');
    expect(state.requestId).toBeNull();
    expect(state.error).toBeNull();
    expect(state.transcript).toBe('first');
  });

  it('fails with a typed error on a malformed chunk without leaking parse details', async () => {
    const state = await streamGeneration({
      requestId: 'req-1',
      chunks: chunksOf({ requestId: 'req-1', token: 'SECRET_TOKEN_VALUE' }),
      onChunk: async (): Promise<void> => undefined,
    });

    expect(state.status).toBe('failed');
    expect(state.error?.code).toBe('invalid_chunk');
    expect(JSON.stringify(state)).not.toContain('SECRET_TOKEN_VALUE');
  });

  it('rejects a chunk from a different request', async () => {
    const state = await streamGeneration({
      requestId: 'req-1',
      chunks: chunksOf({ ...chunk('stale'), requestId: 'other-req' }),
      onChunk: async (): Promise<void> => undefined,
    });

    expect(state.status).toBe('failed');
    expect(state.error?.code).toBe('stale_chunk');
  });

  it('fails when the source ends without a final chunk', async () => {
    const state = await streamGeneration({
      requestId: 'req-1',
      chunks: chunksOf(chunk('only')),
      onChunk: async (): Promise<void> => undefined,
    });

    expect(state.status).toBe('failed');
    expect(state.error?.code).toBe('incomplete_stream');
  });
});
