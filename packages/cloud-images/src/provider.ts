import { PROVIDER_SECRET_SCOPE, type SecretStore } from './secretStore';

export type ImageSize = '1024x1024' | '1024x1536' | '1536x1024';

export interface GenerateImageRequest {
  prompt: string;
  size: ImageSize;
}

export interface GeneratedImage {
  id: string;
  mimeType: string;
  base64: string;
  model: string;
}

export interface CloudImageProvider {
  id: 'openai-images';
  generate(request: GenerateImageRequest, apiKey: string): Promise<GeneratedImage>;
}

export function buildOpenAIImageRequestBody(
  request: GenerateImageRequest,
  model: string,
): Record<string, unknown> {
  return {
    model,
    prompt: request.prompt,
    size: request.size,
    response_format: 'b64_json',
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseOpenAIImageResponse(input: unknown, model: string): GeneratedImage {
  if (!isRecord(input) || !Array.isArray(input.data) || input.data.length === 0) {
    throw new Error('invalid image response: data');
  }
  const first = input.data[0];
  if (!isRecord(first) || typeof first.b64_json !== 'string' || first.b64_json.length === 0) {
    throw new Error('invalid image response: b64_json');
  }
  return {
    id: typeof input.id === 'string' ? input.id : 'synthetic-image',
    mimeType: 'image/png',
    base64: first.b64_json,
    model,
  };
}

export class MockOpenAIImageProvider implements CloudImageProvider {
  readonly id = 'openai-images';

  async generate(request: GenerateImageRequest, _apiKey: string): Promise<GeneratedImage> {
    const body = buildOpenAIImageRequestBody(request, 'synthetic-image-model');
    return {
      id: 'synthetic-image',
      mimeType: 'image/png',
      base64: Buffer.from(JSON.stringify(body)).toString('base64'),
      model: 'synthetic-image-model',
    };
  }
}

export type ImageGenerationErrorCode = 'missing_key' | 'provider_failed';

const PROVIDER_MESSAGES: Record<ImageGenerationErrorCode, string> = {
  missing_key: 'No provider key is stored. Add one in Settings first.',
  provider_failed: 'Image generation failed. Check the provider key and try again.',
};

/**
 * Fixed-code error: upstream status text, native exceptions, and key material
 * never reach logs, UI state, or API responses through this boundary.
 */
export class ImageProviderError extends Error {
  readonly code: ImageGenerationErrorCode;

  constructor(code: ImageGenerationErrorCode) {
    super(PROVIDER_MESSAGES[code]);
    this.name = 'ImageProviderError';
    this.code = code;
  }
}

export interface ImageHttpResponse {
  status: number;
  json(): Promise<unknown>;
}

export interface ImageHttpClient {
  post(url: string, headers: Record<string, string>, body: string): Promise<ImageHttpResponse>;
}

export interface OpenAIImageProviderConfig {
  http: ImageHttpClient;
  model?: string;
  endpoint?: string;
}

const DEFAULT_MODEL = 'gpt-image-1';
const DEFAULT_ENDPOINT = 'https://api.openai.com/v1/images/generations';

/**
 * Master-side OpenAI Images adapter. HTTP is injected so tests are offline and
 * the key exists only inside the Authorization header of a single request.
 */
export class OpenAIImageProvider implements CloudImageProvider {
  readonly id = 'openai-images' as const;
  private readonly http: ImageHttpClient;
  private readonly model: string;
  private readonly endpoint: string;

  constructor(config: OpenAIImageProviderConfig) {
    this.http = config.http;
    this.model = config.model ?? DEFAULT_MODEL;
    this.endpoint = config.endpoint ?? DEFAULT_ENDPOINT;
  }

  async generate(request: GenerateImageRequest, apiKey: string): Promise<GeneratedImage> {
    if (apiKey.length === 0) {
      throw new ImageProviderError('missing_key');
    }

    const body = JSON.stringify(buildOpenAIImageRequestBody(request, this.model));
    let response: ImageHttpResponse;
    try {
      response = await this.http.post(
        this.endpoint,
        {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body,
      );
    } catch {
      throw new ImageProviderError('provider_failed');
    }

    if (response.status !== 200) {
      throw new ImageProviderError('provider_failed');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ImageProviderError('provider_failed');
    }

    try {
      return parseOpenAIImageResponse(payload, this.model);
    } catch {
      throw new ImageProviderError('provider_failed');
    }
  }
}

/**
 * Reads the key from the keystore at call time and hands it straight to the
 * provider. The returned image contains no key, so UI and API surfaces never
 * need to hold the raw credential.
 */
export async function generateWithStoredKey(
  provider: CloudImageProvider,
  store: SecretStore,
  request: GenerateImageRequest,
): Promise<GeneratedImage> {
  const apiKey = await store.get(PROVIDER_SECRET_SCOPE);
  if (apiKey === undefined || apiKey.length === 0) {
    throw new ImageProviderError('missing_key');
  }
  return provider.generate(request, apiKey);
}
