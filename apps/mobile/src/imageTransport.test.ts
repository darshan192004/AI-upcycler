// Dual-runner test (root Vitest + mobile Jest): framework globals only, no
// runner-specific imports — see androidKeystore.test.ts for the same pattern.
import {
  buildTxt2ImgRequest,
  createFallbackImageGenerator,
  createRemoteImageGenerator,
  parseImageSize,
  parseTxt2ImgResponse,
} from './imageTransport';

describe('parseImageSize', () => {
  it('parses WxH sizes', () => {
    expect(parseImageSize('1024x1536')).toEqual({ width: 1024, height: 1536 });
    expect(parseImageSize('1024x1024')).toEqual({ width: 1024, height: 1024 });
  });

  it('returns null for malformed sizes', () => {
    expect(parseImageSize('bogus')).toBeNull();
    expect(parseImageSize('1024')).toBeNull();
    expect(parseImageSize('0x10')).toBeNull();
  });
});

describe('buildTxt2ImgRequest', () => {
  it('maps prompt and size into an A1111-style txt2img body', () => {
    expect(buildTxt2ImgRequest('a cat on a mat', '1536x1024')).toEqual({
      prompt: 'a cat on a mat',
      width: 1536,
      height: 1024,
      steps: 20,
    });
  });
});

describe('parseTxt2ImgResponse', () => {
  it('extracts the first base64 image and defaults the model label', () => {
    expect(parseTxt2ImgResponse({ images: ['QUJD'] })).toEqual({
      base64: 'QUJD',
      model: 'local-sd-server',
    });
  });

  it('keeps a server-reported model name', () => {
    expect(parseTxt2ImgResponse({ images: ['QUJD'], model: 'tiny-sd15' })).toEqual({
      base64: 'QUJD',
      model: 'tiny-sd15',
    });
  });

  it('returns null when no usable image is present', () => {
    expect(parseTxt2ImgResponse({})).toBeNull();
    expect(parseTxt2ImgResponse({ images: [] })).toBeNull();
    expect(parseTxt2ImgResponse({ images: [123] })).toBeNull();
    expect(parseTxt2ImgResponse(null)).toBeNull();
    expect(parseTxt2ImgResponse('nope')).toBeNull();
  });

  it('rejects empty/whitespace image strings so the labelled fallback fires', () => {
    expect(parseTxt2ImgResponse({ images: [''] })).toBeNull();
    expect(parseTxt2ImgResponse({ images: ['   '] })).toBeNull();
  });
});

interface FakeCall {
  url: unknown;
  init: unknown;
}

function fakeFetch(responseBody: unknown, ok = true, status = 200): { impl: typeof fetch; calls: FakeCall[] } {
  const calls: FakeCall[] = [];
  const impl = (async (url: unknown, init?: unknown) => {
    calls.push({ url, init });
    return { ok, status, json: async () => responseBody };
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe('createRemoteImageGenerator', () => {
  it('posts the txt2img request and maps the image result', async () => {
    const fake = fakeFetch({ images: ['QUJD'], model: 'tiny-sd15' });
    const generate = createRemoteImageGenerator('http://127.0.0.1:18081/sdapi/v1/txt2img', fake.impl);
    const result = await generate({ prompt: 'a cat', size: '1024x1024' });
    expect(result).toEqual({
      id: 'remote-image',
      mimeType: 'image/png',
      base64: 'QUJD',
      model: 'tiny-sd15',
    });
    const init = fake.calls[0]?.init as { body: string };
    expect(JSON.parse(init.body)).toEqual({
      prompt: 'a cat',
      width: 1024,
      height: 1024,
      steps: 20,
    });
  });

  it('throws on HTTP errors and on unusable responses', async () => {
    const errGen = createRemoteImageGenerator('http://x', fakeFetch({}, false, 500).impl);
    await expect(errGen({ prompt: 'x', size: '1024x1024' })).rejects.toThrow('500');

    const emptyGen = createRemoteImageGenerator('http://x', fakeFetch({ images: [] }).impl);
    await expect(emptyGen({ prompt: 'x', size: '1024x1024' })).rejects.toThrow('no image');

    const blankGen = createRemoteImageGenerator('http://x', fakeFetch({ images: [''] }).impl);
    await expect(blankGen({ prompt: 'x', size: '1024x1024' })).rejects.toThrow('no image');
  });

  it('throws when the fetch itself rejects (network unreachable)', async () => {
    const impl = (async () => {
      throw new Error('Network request failed');
    }) as unknown as typeof fetch;
    const gen = createRemoteImageGenerator('http://x', impl);
    await expect(gen({ prompt: 'x', size: '1024x1024' })).rejects.toThrow('Network request failed');
  });

  it('aborts after the timeout when the server never responds', async () => {
    const impl = ((_url: unknown, init?: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      })) as unknown as typeof fetch;
    const gen = createRemoteImageGenerator('http://x', impl, 20);
    await expect(gen({ prompt: 'x', size: '1024x1024' })).rejects.toThrow('Aborted');
  });
});

describe('createFallbackImageGenerator', () => {
  const local = async () => ({
    id: 'local-demo-image',
    mimeType: 'image/png',
    base64: 'demo',
    model: 'local-demo',
  });

  it('falls back to the labelled local generator when the remote one fails', async () => {
    const failing = async (): Promise<never> => {
      throw new Error('unreachable');
    };
    const generate = createFallbackImageGenerator(failing, local);
    const result = (await generate({ prompt: 'x', size: '1024x1024' })) as { model: string };
    expect(result.model).toBe('local-demo');
  });

  it('prefers the remote result when it succeeds', async () => {
    const remote = async () => ({
      id: 'remote-image',
      mimeType: 'image/png',
      base64: 'real',
      model: 'tiny-sd15',
    });
    const generate = createFallbackImageGenerator(remote, local);
    const result = await generate({ prompt: 'x', size: '1024x1024' });
    expect(result).toEqual({
      id: 'remote-image',
      mimeType: 'image/png',
      base64: 'real',
      model: 'tiny-sd15',
    });
  });
});
