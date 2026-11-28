import { parseChatChunk, type ChatChunk, type PlacementPlan } from '@ai-upcycler/protocol';

export type GenerationStatus = 'idle' | 'streaming' | 'complete' | 'stopped' | 'failed';

export type GenerationErrorCode =
  | 'invalid_chunk'
  | 'stale_chunk'
  | 'incomplete_stream'
  | 'stream_failed'
  | 'generation_failed';

export interface GenerationError {
  code: GenerationErrorCode;
  message: string;
}

export interface GenerationState {
  status: GenerationStatus;
  requestId: string | null;
  transcript: string;
  contributors: string[];
  error: GenerationError | null;
}

export interface ContributorBadge {
  deviceId: string;
  layerRange: string;
  bytes: number;
}

export interface StreamGenerationInput {
  requestId: string;
  chunks: AsyncIterable<unknown>;
  onChunk: (chunk: ChatChunk) => void | Promise<void>;
  isStopped?: () => boolean;
}

const MESSAGES: Record<GenerationErrorCode, string> = {
  invalid_chunk: 'A malformed token was received from the cluster.',
  stale_chunk: 'A token from a previous request was ignored.',
  incomplete_stream: 'The reply ended before the final token.',
  stream_failed: 'The token stream could not be read.',
  generation_failed: 'Generation failed. Try the request again.',
};

export function createGenerationState(): GenerationState {
  return {
    status: 'idle',
    requestId: null,
    transcript: '',
    contributors: [],
    error: null,
  };
}

export function startGeneration(requestId: string): GenerationState {
  return {
    status: 'streaming',
    requestId,
    transcript: '',
    contributors: [],
    error: null,
  };
}

export function stopGeneration(state: GenerationState): GenerationState {
  return { ...state, status: 'stopped', requestId: null, error: null };
}

export function failGeneration(
  state: GenerationState,
  code: GenerationErrorCode = 'generation_failed',
): GenerationState {
  return {
    ...state,
    status: 'failed',
    requestId: null,
    error: { code, message: MESSAGES[code] },
  };
}

export function buildSplitSummary(plan: PlacementPlan | null): ContributorBadge[] {
  if (plan === null) {
    return [];
  }
  return plan.assignments.map((assignment) => ({
    deviceId: assignment.deviceId,
    layerRange: `${assignment.startLayer}-${assignment.endLayer}`,
    bytes: assignment.bytes,
  }));
}

/**
 * Consumes validated chunks as they arrive and forwards each one to `onChunk`
 * immediately — the reply is rendered incrementally, never buffered to the end.
 * Stop, malformed input, stale request ids, and truncated streams all leave a
 * terminal state with no active request id.
 */
export async function streamGeneration(input: StreamGenerationInput): Promise<GenerationState> {
  const state = startGeneration(input.requestId);

  try {
    for await (const raw of input.chunks) {
      if (input.isStopped?.() === true) {
        return stopGeneration(state);
      }

      let parsed: ChatChunk;
      try {
        parsed = parseChatChunk(raw);
      } catch {
        return failGeneration(state, 'invalid_chunk');
      }

      if (parsed.requestId !== input.requestId) {
        return failGeneration(state, 'stale_chunk');
      }

      if (!state.contributors.includes(parsed.deviceId)) {
        state.contributors.push(parsed.deviceId);
      }
      state.transcript += parsed.token;

      try {
        await input.onChunk(parsed);
      } catch {
        return failGeneration(state, 'stream_failed');
      }

      if (parsed.final) {
        return { ...state, status: 'complete', requestId: null };
      }
    }
  } catch {
    return failGeneration(state, 'stream_failed');
  }

  return failGeneration(state, 'incomplete_stream');
}
