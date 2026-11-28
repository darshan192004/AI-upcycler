import { describe, expect, it } from 'vitest';
import {
  completeImageGeneration,
  createImageGenerationState,
  failImageGeneration,
  startImageGeneration,
} from './imagesState';

const result = {
  id: 'image-1',
  mimeType: 'image/png',
  base64: 'c3ludGhldGlj',
  model: 'synthetic-image-model',
};

describe('image generation state', () => {
  it('starts idle and clears prior result and error when a new generation starts', () => {
    const initial = createImageGenerationState();
    expect(initial).toEqual({ status: 'idle', result: null, error: null });

    const completed = completeImageGeneration(initial, result);
    const restarted = startImageGeneration(completed);
    expect(restarted).toEqual({ status: 'generating', result: null, error: null });
  });

  it('keeps only the whitelisted result fields so a key cannot ride into UI state', () => {
    const state = completeImageGeneration(createImageGenerationState(), {
      ...result,
      apiKey: 'synthetic-secret-value',
      Authorization: 'synthetic-secret-value',
    });

    expect(state.status).toBe('complete');
    expect(state.result).toEqual(result);
    expect(JSON.stringify(state)).not.toContain('synthetic-secret-value');
  });

  it('rejects a malformed result with a fixed error and no leaked value', () => {
    const state = completeImageGeneration(startImageGeneration(createImageGenerationState()), {
      ...result,
      base64: 'synthetic-secret-value',
      extra: 'synthetic-secret-value',
      id: 42,
    });

    expect(state.status).toBe('failed');
    expect(state.error).toEqual({
      code: 'provider_failed',
      message: 'Image generation failed. Check the provider key and try again.',
    });
    expect(JSON.stringify(state)).not.toContain('synthetic-secret-value');
  });

  it('maps a missing-key failure to a clear fixed message', () => {
    const state = failImageGeneration(startImageGeneration(createImageGenerationState()), {
      code: 'missing_key',
      message: 'synthetic-secret-value',
    });

    expect(state).toEqual({
      status: 'failed',
      result: null,
      error: {
        code: 'missing_key',
        message: 'No provider key is stored. Add one in Settings first.',
      },
    });
  });

  it('never renders exception text from a provider failure', () => {
    const state = failImageGeneration(
      startImageGeneration(createImageGenerationState()),
      new Error('synthetic-secret-value'),
    );

    expect(state.status).toBe('failed');
    expect(state.error?.code).toBe('provider_failed');
    expect(JSON.stringify(state)).not.toContain('synthetic-secret-value');
  });

  it('uses a generic fixed message for an unknown failure code', () => {
    const state = failImageGeneration(startImageGeneration(createImageGenerationState()), {
      code: 'unexpected_vendor_code',
    });

    expect(state.error).toEqual({
      code: 'provider_failed',
      message: 'Image generation failed. Check the provider key and try again.',
    });
  });
});
