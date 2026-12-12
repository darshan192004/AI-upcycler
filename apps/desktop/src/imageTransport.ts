import type { ImageSize } from '@ai-upcycler/ui';

/**
 * Real image generation over HTTP (A1111-style txt2img API), mirroring the
 * chat transport pattern: call a local OpenAI-compatible-adjacent server,
 * parse its response, and let the caller fall back to the labelled local
 * demo generator when the server is unreachable. Pure logic only (no React
 * Native imports) so it runs under the root Vitest suite.
 *
 * Server contract: POST {prompt, width, height, steps} ->
 * {images: [base64Png, ...], model?: string}. A compatible local server is
 * `D:\ai-upcycler-target\evidence\sd_server.py` (diffusers, CPU) on :18081 —
 * direct localhost from desktop; from the phone via `adb reverse tcp:18081`.
 */

export const LOCAL_IMAGE_ENDPOINT = 'http://127.0.0.1:18081/sdapi/v1/txt2img';

export interface GeneratedImage {
  id: string;
  mimeType: string;
  base64: string;
  model: string;
}

export type ImageGeneratorFn = (request: {
  prompt: string;
  size: ImageSize;
}) => Promise<unknown>;

export function parseImageSize(size: string): { width: number; height: number } | null {
  const match = /^(\d+)x(\d+)$/.exec(size);
  if (match === null) {
    return null;
  }
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

export function buildTxt2ImgRequest(
  prompt: string,
  size: ImageSize,
): { prompt: string; width: number; height: number; steps: number } {
  const parsed = parseImageSize(size) ?? { width: 1024, height: 1024 };
  return { prompt, width: parsed.width, height: parsed.height, steps: 20 };
}

export function parseTxt2ImgResponse(
  body: unknown,
): { base64: string; model: string } | null {
  if (body === null || typeof body !== 'object') {
    return null;
  }
  const record = body as Record<string, unknown>;
  const images = record.images;
  if (
    !Array.isArray(images) ||
    images.length === 0 ||
    typeof images[0] !== 'string' ||
    images[0].trim().length === 0
  ) {
    return null;
  }
  const model =
    typeof record.model === 'string' && record.model.length > 0
      ? record.model
      : 'local-sd-server';
  return { base64: images[0], model };
}

export function createRemoteImageGenerator(
  endpoint: string = LOCAL_IMAGE_ENDPOINT,
  fetchImpl: typeof fetch = fetch,
  // Local CPU diffusion at 1024px takes minutes; allow for it.
  timeoutMs = 600_000,
): (request: { prompt: string; size: ImageSize }) => Promise<GeneratedImage> {
  return async (request) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildTxt2ImgRequest(request.prompt, request.size)),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Image server responded with status ${response.status}.`);
      }
      const parsed = parseTxt2ImgResponse((await response.json()) as unknown);
      if (parsed === null) {
        throw new Error('Image server returned no image.');
      }
      return {
        id: 'remote-image',
        mimeType: 'image/png',
        base64: parsed.base64,
        model: parsed.model,
      };
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * Prefer the remote (real) generator; on any failure fall back to the local
 * generator, whose result is labelled `local-demo` so the UI never presents
 * a placeholder as a real generation.
 */
export function createFallbackImageGenerator(
  remote: ImageGeneratorFn,
  local: ImageGeneratorFn,
): ImageGeneratorFn {
  return async (request) => {
    try {
      return await remote(request);
    } catch {
      return local(request);
    }
  };
}
