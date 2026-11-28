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
