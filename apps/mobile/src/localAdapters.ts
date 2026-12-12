import type { RuntimeController } from '@ai-upcycler/engine-client';
import type { PlacementPlan } from '@ai-upcycler/protocol';
import type { ImageSize } from '@ai-upcycler/ui';

/**
 * Device-free placeholder adapters for the app shell. They make every screen
 * reachable without a native bridge, a LAN listener, or a provider key. They
 * are NOT a runtime, a real chunk source, or a cloud call and must not be read
 * as device evidence.
 */

/** One request id is reused for the local demo stream (accepted Task 13 tradeoff). */
export const LOCAL_REQUEST_ID = 'local-chat';

/** Placeholder only: replace with the master device's actual LAN address. */
export const LOCAL_MASTER_ENDPOINT = 'http://192.168.1.24:1420';

/** Local identity used by the placeholder catalog and demo chunk attribution. */
export const LOCAL_MASTER_DEVICE_ID = 'local-master';

/** 1x1 transparent PNG so the demo result is a renderable, key-free placeholder. */
const LOCAL_DEMO_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/**
 * Dev LLM endpoint: a local OpenAI-compatible server (llama-server) serving
 * the GGUF model. On mobile the laptop server is reached via
 * `adb reverse tcp:18080 tcp:18080`; on desktop it is plain localhost.
 * Replace with the paired coordinator's real inference endpoint in product use.
 */
export const LOCAL_LLM_ENDPOINT = 'http://127.0.0.1:18080';
export const LOCAL_LLM_MODEL = 'qwen2.5-0.5b-instruct-q4_k_m';

interface LlmChatCompletion {
  choices?: readonly { message?: { content?: string } }[];
}

/**
 * Real LLM reply from the local inference server. Uses a single
 * non-streaming request: RN's fetch streaming-body support proved unreliable
 * on device (request reaches the server, body reads fail), while buffered
 * JSON is dependable. Tokens are still yielded word-by-word so the chat UI
 * streams progressively. Throws on transport/HTTP errors; the generation
 * state machine surfaces that as a failed state (no silent demo substitution).
 */
export async function* createLlmChatChunks(
  prompt: string,
  requestId: string,
  endpoint: string = LOCAL_LLM_ENDPOINT,
): AsyncGenerator<unknown> {
  const deviceId = LOCAL_MASTER_DEVICE_ID;
  let response: Response;
  try {
    response = await fetch(`${endpoint}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: LOCAL_LLM_MODEL,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        max_tokens: 256,
        temperature: 0.7,
      }),
    });
  } catch {
    throw new Error(`LLM endpoint unreachable at ${endpoint}. Is llama-server running?`);
  }
  if (!response.ok) {
    throw new Error(`LLM endpoint returned HTTP ${response.status}.`);
  }

  const json = (await response.json()) as LlmChatCompletion;
  const content = json.choices?.[0]?.message?.content ?? '';
  for (const word of content.split(/(?<=\s)/)) {
    if (word.length > 0) {
      yield { requestId, deviceId, token: word, final: false };
    }
  }

  yield { requestId, deviceId, token: ' ', final: true };
}

export function createLocalRuntimeController(): RuntimeController {
  return {
    unload: async (): Promise<void> => undefined,
    restart: async (): Promise<void> => undefined,
  };
}

export async function* createLocalDemoChunks(
  plan: PlacementPlan | null,
  requestId: string,
): AsyncGenerator<unknown> {
  const deviceIds = plan?.assignments.map((assignment) => assignment.deviceId) ?? [];
  const words = 'Local demo reply. Pair a second device to see real layer contributors.'.split(' ');
  for (let index = 0; index < words.length; index += 1) {
    yield {
      requestId,
      deviceId: deviceIds[index % Math.max(deviceIds.length, 1)] ?? LOCAL_MASTER_DEVICE_ID,
      token: `${words[index] ?? ''} `,
      final: false,
    };
  }
  yield {
    requestId,
    deviceId: deviceIds[0] ?? LOCAL_MASTER_DEVICE_ID,
    token: ' ',
    final: true,
  };
}

export function createLocalImageGenerator(): (request: {
  prompt: string;
  size: ImageSize;
}) => Promise<unknown> {
  return async () => ({
    id: 'local-demo-image',
    mimeType: 'image/png',
    base64: LOCAL_DEMO_PNG,
    model: 'local-demo',
  });
}
