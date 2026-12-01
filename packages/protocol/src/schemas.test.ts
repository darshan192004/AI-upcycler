import { describe, expect, it } from 'vitest';
import {
  parseChatChunk,
  parseGenerationEvent,
  parseGenerationFailed,
  parseGenerationImage,
  parseGenerationRequest,
  parseGenerationStarted,
  parsePairingSession,
  parsePlacementPlan,
  parseWorkerHeartbeat,
  ProtocolError,
} from './schemas';

describe('protocol schemas', () => {
  it('parses valid pairing sessions', () => {
    const parsed = parsePairingSession({
      id: 'session-1',
      kind: 'qr',
      expiresAt: '2026-11-28T12:00:00.000Z',
      tokenHash: 'synthetic-hash',
    });
    expect(parsed.kind).toBe('qr');
  });

  it('rejects malformed pairing sessions', () => {
    expect(() => parsePairingSession({ kind: 'pin' })).toThrow(ProtocolError);
    expect(() =>
      parsePairingSession({
        id: 'session-1',
        kind: 'otp',
        expiresAt: 'not-a-date',
        tokenHash: 'synthetic-hash',
      }),
    ).toThrow('expiresAt');
  });

  it('parses worker heartbeat and placement plan', () => {
    const heartbeat = parseWorkerHeartbeat({
      deviceId: 'phone-1',
      name: 'Phone',
      role: 'worker',
      ramBytes: 4_000_000_000,
      bandwidthMbps: 80,
      observedAt: '2026-11-28T12:00:00.000Z',
    });
    expect(heartbeat.role).toBe('worker');

    const plan = parsePlacementPlan({
      modelId: 'gemma-3-4b-q4',
      totalLayers: 8,
      assignments: [{ deviceId: 'phone-1', startLayer: 0, endLayer: 4, bytes: 100 }],
    });
    expect(plan.assignments[0]?.endLayer).toBe(4);
  });

  it('rejects reversed layer ranges and bad chat chunks', () => {
    expect(() =>
      parsePlacementPlan({
        modelId: 'gemma-3-4b-q4',
        totalLayers: 8,
        assignments: [{ deviceId: 'phone-1', startLayer: 4, endLayer: 2, bytes: 100 }],
      }),
    ).toThrow(ProtocolError);
    expect(() => parseChatChunk({ requestId: 'r', deviceId: 'd', token: 'x', final: 'yes' })).toThrow(
      ProtocolError,
    );
  });
});

describe('generation schemas', () => {
  it('parses a valid generation request and rejects unsupported sizes', () => {
    const request = parseGenerationRequest({
      requestId: 'gen-1',
      prompt: 'a synthetic prompt',
      provider: 'openai',
      size: '1024x1536',
    });
    expect(request.size).toBe('1024x1536');
    expect(() =>
      parseGenerationRequest({
        requestId: 'gen-1',
        prompt: 'a synthetic prompt',
        provider: 'openai',
        size: '999x999',
      }),
    ).toThrow('size');
    expect(() =>
      parseGenerationRequest({
        requestId: 'gen-1',
        prompt: 'a synthetic prompt',
        provider: '',
        size: '1024x1024',
      }),
    ).toThrow('provider');
  });

  it('parses a valid generation started event and rejects a bad timestamp', () => {
    const started = parseGenerationStarted({
      kind: 'started',
      requestId: 'gen-1',
      deviceId: 'master-1',
      startedAt: '2026-11-28T12:00:00.000Z',
    });
    expect(started.kind).toBe('started');
    expect(() =>
      parseGenerationStarted({
        kind: 'started',
        requestId: 'gen-1',
        deviceId: 'master-1',
        startedAt: 'not-a-date',
      }),
    ).toThrow('startedAt');
  });

  it('parses a valid generation image event and rejects bad mime types and byte counts', () => {
    const image = parseGenerationImage({
      kind: 'image',
      requestId: 'gen-1',
      imageId: 'img-1',
      mimeType: 'image/png',
      bytes: 2048,
      base64: 'c3ludGhldGljLWltYWdl',
    });
    expect(image.mimeType).toBe('image/png');
    expect(() =>
      parseGenerationImage({
        kind: 'image',
        requestId: 'gen-1',
        imageId: 'img-1',
        mimeType: 'application/pdf',
        bytes: 2048,
        base64: 'c3ludGhldGljLWltYWdl',
      }),
    ).toThrow('mimeType');
    expect(() =>
      parseGenerationImage({
        kind: 'image',
        requestId: 'gen-1',
        imageId: 'img-1',
        mimeType: 'image/png',
        bytes: 2.5,
        base64: 'c3ludGhldGljLWltYWdl',
      }),
    ).toThrow('bytes');
  });

  it('parses a valid generation failed event and rejects an empty error code', () => {
    const failed = parseGenerationFailed({
      kind: 'failed',
      requestId: 'gen-1',
      deviceId: 'master-1',
      code: 'provider_unavailable',
      message: 'synthetic provider message',
      failedAt: '2026-11-28T12:01:00.000Z',
    });
    expect(failed.code).toBe('provider_unavailable');
    expect(() =>
      parseGenerationFailed({
        kind: 'failed',
        requestId: 'gen-1',
        deviceId: 'master-1',
        code: '',
        message: 'synthetic provider message',
        failedAt: '2026-11-28T12:01:00.000Z',
      }),
    ).toThrow('code');
  });

  it('parses each discriminated generation event kind', () => {
    const base = { requestId: 'gen-1', deviceId: 'master-1' };
    expect(
      parseGenerationEvent({ kind: 'started', ...base, startedAt: '2026-11-28T12:00:00.000Z' }).kind,
    ).toBe('started');
    expect(
      parseGenerationEvent({
        kind: 'image',
        requestId: 'gen-1',
        imageId: 'img-1',
        mimeType: 'image/webp',
        bytes: 1,
        base64: 'c3ludGhldGljLWltYWdl',
      }).kind,
    ).toBe('image');
    expect(
      parseGenerationEvent({
        kind: 'failed',
        ...base,
        code: 'timeout',
        message: 'synthetic timeout',
        failedAt: '2026-11-28T12:02:00.000Z',
      }).kind,
    ).toBe('failed');
  });

  it('rejects unknown generation event kinds and malformed payloads', () => {
    expect(() => parseGenerationEvent({ kind: 'complete', requestId: 'gen-1' })).toThrow(
      ProtocolError,
    );
    expect(() => parseGenerationEvent({ requestId: 'gen-1' })).toThrow('kind');
    expect(() =>
      parseGenerationEvent({
        kind: 'started',
        requestId: 'gen-1',
        deviceId: 'master-1',
        startedAt: 'not-a-date',
      }),
    ).toThrow('startedAt');
  });

  it('strips credential-like fields instead of echoing them into parsed messages', () => {
    const parsed = parseGenerationRequest({
      requestId: 'gen-1',
      prompt: 'a synthetic prompt',
      provider: 'openai',
      size: '1024x1024',
      token: 'synthetic-token',
      apiKey: 'synthetic-key',
    });
    expect(JSON.stringify(parsed)).not.toContain('synthetic-token');
    expect(JSON.stringify(parsed)).not.toContain('synthetic-key');
    expect(Object.keys(parsed).sort()).toEqual(['prompt', 'provider', 'requestId', 'size']);
  });
});
