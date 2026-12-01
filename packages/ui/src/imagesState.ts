export type ImageStatus = 'idle' | 'generating' | 'complete' | 'failed';
export type ImageSize = '1024x1024' | '1024x1536' | '1536x1024';

export interface ImageResultView {
  id: string;
  mimeType: string;
  base64: string;
  model: string;
}

export interface ImageErrorView {
  code: 'missing_key' | 'provider_failed';
  message: string;
}

export interface ImageGenerationState {
  status: ImageStatus;
  result: ImageResultView | null;
  error: ImageErrorView | null;
}

const MESSAGES: Record<ImageErrorView['code'], string> = {
  missing_key: 'No provider key is stored. Add one in Settings first.',
  provider_failed: 'Image generation failed. Check the provider key and try again.',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireText(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('invalid image result');
  }
  return value;
}

function parseResultView(input: unknown): ImageResultView {
  if (!isRecord(input)) {
    throw new Error('invalid image result');
  }
  // Whitelist fields: a vendor payload (or a key) can never flow into UI state.
  return {
    id: requireText(input.id),
    mimeType: requireText(input.mimeType),
    base64: requireText(input.base64),
    model: requireText(input.model),
  };
}

function failed(
  state: ImageGenerationState,
  code: ImageErrorView['code'],
): ImageGenerationState {
  return {
    ...state,
    status: 'failed',
    result: null,
    error: { code, message: MESSAGES[code] },
  };
}

export function createImageGenerationState(): ImageGenerationState {
  return { status: 'idle', result: null, error: null };
}

export function startImageGeneration(state: ImageGenerationState): ImageGenerationState {
  return { ...state, status: 'generating', result: null, error: null };
}

export function completeImageGeneration(
  state: ImageGenerationState,
  result: unknown,
): ImageGenerationState {
  try {
    return { ...state, status: 'complete', result: parseResultView(result), error: null };
  } catch {
    return failed(state, 'provider_failed');
  }
}

export function failImageGeneration(
  state: ImageGenerationState,
  failure: unknown,
): ImageGenerationState {
  // Only the fixed code is read; failure text is deliberately discarded.
  const code =
    isRecord(failure) && failure.code === 'missing_key' ? 'missing_key' : 'provider_failed';
  return failed(state, code);
}
