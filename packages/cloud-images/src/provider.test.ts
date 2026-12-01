import { describe, expect, it } from 'vitest';
import {
  buildOpenAIImageRequestBody,
  generateWithStoredKey,
  MockOpenAIImageProvider,
  OpenAIImageProvider,
  parseOpenAIImageResponse,
  type ImageHttpClient,
  type ImageHttpResponse,
} from './provider';
import { createProviderSecretStore, PROVIDER_SECRET_SCOPE, type ProviderSecretBridge } from './secretStore';

describe('cloud images', () => {
  it('builds an OpenAI-compatible request body without secrets', () => {
    const body = buildOpenAIImageRequestBody(
      { prompt: 'a red bicycle', size: '1024x1024' },
      'synthetic-image-model',
    );
    expect(body).toEqual({
      model: 'synthetic-image-model',
      prompt: 'a red bicycle',
      size: '1024x1024',
      response_format: 'b64_json',
    });
    expect(JSON.stringify(body)).not.toMatch(/sk-|Bearer/i);
  });

  it('parses synthetic responses and rejects malformed ones', () => {
    const parsed = parseOpenAIImageResponse(
      { id: 'image-1', data: [{ b64_json: 'c3ludGhldGlj' }] },
      'synthetic-image-model',
    );
    expect(parsed.mimeType).toBe('image/png');
    expect(() => parseOpenAIImageResponse({ data: [] }, 'm')).toThrow('data');
  });

  it('generates without a real credential', async () => {
    const image = await new MockOpenAIImageProvider().generate(
      { prompt: 'a red bicycle', size: '1024x1024' },
      'synthetic-key',
    );
    expect(image.id).toBe('synthetic-image');
  });
});

const SYNTHETIC_KEY = 'synthetic-provider-key-value';

function response(payload: unknown, status = 200): ImageHttpResponse {
  return {
    status,
    json: async (): Promise<unknown> => payload,
  };
}

function makeHttp(
  result: ImageHttpResponse | Error,
): ImageHttpClient & { calls: Array<{ url: string; headers: Record<string, string>; body: string }> } {
  const calls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
  return {
    calls,
    post: async (
      url: string,
      headers: Record<string, string>,
      body: string,
    ): Promise<ImageHttpResponse> => {
      calls.push({ url, headers, body });
      if (result instanceof Error) {
        throw result;
      }
      return result;
    },
  };
}

function makeSecretBridge(): ProviderSecretBridge {
  let stored: string | null = null;
  return {
    read: async (): Promise<string | null> => stored,
    write: async (_scope, value): Promise<void> => {
      stored = value;
    },
    delete: async (): Promise<void> => {
      stored = null;
    },
  };
}

describe('OpenAIImageProvider', () => {
  it('posts the OpenAI body with a bearer header and returns an image without a key field', async () => {
    const http = makeHttp(response({ id: 'image-1', data: [{ b64_json: 'c3ludGhldGlj' }] }));
    const provider = new OpenAIImageProvider({ http, model: 'synthetic-image-model' });

    const image = await provider.generate(
      { prompt: 'a red bicycle', size: '1024x1536' },
      SYNTHETIC_KEY,
    );

    expect(http.calls).toHaveLength(1);
    expect(http.calls[0]?.headers).toEqual({
      Authorization: `Bearer ${SYNTHETIC_KEY}`,
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(http.calls[0]?.body ?? '{}')).toEqual({
      model: 'synthetic-image-model',
      prompt: 'a red bicycle',
      size: '1024x1536',
      response_format: 'b64_json',
    });
    expect(image.model).toBe('synthetic-image-model');
    expect(JSON.stringify(image)).not.toContain(SYNTHETIC_KEY);
  });

  it('uses a fixed error for a non-success response without upstream text', async () => {
    const http = makeHttp(response({ error: { message: `SECRET ${SYNTHETIC_KEY}` } }, 401));
    const provider = new OpenAIImageProvider({ http });

    await expect(
      provider.generate({ prompt: 'p', size: '1024x1024' }, SYNTHETIC_KEY),
    ).rejects.toMatchObject({
      code: 'provider_failed',
      message: 'Image generation failed. Check the provider key and try again.',
    });
    await expect(
      provider.generate({ prompt: 'p', size: '1024x1024' }, SYNTHETIC_KEY),
    ).rejects.not.toThrow(/SECRET/);
  });

  it('uses a fixed error when the HTTP client throws', async () => {
    const http = makeHttp(new Error(`SECRET ${SYNTHETIC_KEY}`));
    const provider = new OpenAIImageProvider({ http });

    await expect(
      provider.generate({ prompt: 'p', size: '1024x1024' }, SYNTHETIC_KEY),
    ).rejects.toMatchObject({ code: 'provider_failed' });
  });

  it('uses a fixed error for a malformed upstream image payload', async () => {
    const http = makeHttp(response({ data: [] }));
    const provider = new OpenAIImageProvider({ http });

    await expect(
      provider.generate({ prompt: 'p', size: '1024x1024' }, SYNTHETIC_KEY),
    ).rejects.toMatchObject({ code: 'provider_failed' });
  });

  it('refuses an empty key before any network call', async () => {
    const http = makeHttp(response({ id: 'image-1', data: [{ b64_json: 'c3ludGhldGlj' }] }));
    const provider = new OpenAIImageProvider({ http });

    await expect(
      provider.generate({ prompt: 'p', size: '1024x1024' }, ''),
    ).rejects.toMatchObject({ code: 'missing_key' });
    expect(http.calls).toEqual([]);
  });
});

describe('generateWithStoredKey', () => {
  it('reads the key from the keystore and never returns it in the result', async () => {
    const bridge = makeSecretBridge();
    await bridge.write(PROVIDER_SECRET_SCOPE, SYNTHETIC_KEY);
    const store = createProviderSecretStore(bridge);
    const http = makeHttp(response({ id: 'image-1', data: [{ b64_json: 'c3ludGhldGlj' }] }));
    const provider = new OpenAIImageProvider({ http, model: 'synthetic-image-model' });

    const image = await generateWithStoredKey(provider, store, {
      prompt: 'a red bicycle',
      size: '1024x1024',
    });

    expect(http.calls[0]?.headers.Authorization).toBe(`Bearer ${SYNTHETIC_KEY}`);
    expect(JSON.stringify(image)).not.toContain(SYNTHETIC_KEY);
  });

  it('refuses generation with a clear fixed error when no key is stored', async () => {
    const store = createProviderSecretStore(makeSecretBridge());
    const http = makeHttp(response({ id: 'image-1', data: [{ b64_json: 'c3ludGhldGlj' }] }));
    const provider = new OpenAIImageProvider({ http });

    await expect(
      generateWithStoredKey(provider, store, { prompt: 'p', size: '1024x1024' }),
    ).rejects.toMatchObject({
      code: 'missing_key',
      message: 'No provider key is stored. Add one in Settings first.',
    });
    expect(http.calls).toEqual([]);
  });
});
