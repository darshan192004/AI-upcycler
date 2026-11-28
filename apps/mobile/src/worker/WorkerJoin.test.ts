import { describe, expect, it } from 'vitest';
import { CREDENTIAL_KEY, createInMemorySecureStore, type SecureStore } from './credentialStorage';
import {
  buildWorkerHeartbeat,
  joinWorkerCluster,
  WorkerJoinError,
  type JoinRequest,
  type JoinTransport,
  type WorkerDeviceInfo,
} from './WorkerJoin';

const now = new Date('2026-11-28T12:00:00.000Z');
const syntheticHash = 'a'.repeat(64);
const syntheticToken = 'synthetic-one-time-token';

const device: WorkerDeviceInfo = {
  deviceId: 'synthetic-android-1',
  name: 'Synthetic Phone',
  ramBytes: 4_000_000_000,
  bandwidthMbps: 80,
};

function makeQr(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schema: 1,
    endpoint: 'http://192.168.1.42:7433',
    session: {
      id: 'synthetic-session',
      kind: 'qr',
      expiresAt: '2026-11-28T12:01:00.000Z',
      tokenHash: syntheticHash,
    },
    rawToken: syntheticToken,
    ...overrides,
  });
}

function createTransport(failure?: Error): JoinTransport & { calls: JoinRequest[] } {
  const calls: JoinRequest[] = [];
  return {
    calls,
    join: async (request: JoinRequest): Promise<void> => {
      if (failure !== undefined) {
        throw failure;
      }
      calls.push(request);
    },
  };
}

function createFailingStore(): SecureStore {
  return {
    read: async () => null,
    write: async () => {
      throw new Error('synthetic keystore unavailable');
    },
    remove: async () => undefined,
  };
}

describe('buildWorkerHeartbeat', () => {
  it('reports device name, RAM and bandwidth with the worker role', () => {
    expect(buildWorkerHeartbeat(device, now)).toEqual({
      deviceId: device.deviceId,
      name: device.name,
      role: 'worker',
      ramBytes: device.ramBytes,
      bandwidthMbps: device.bandwidthMbps,
      observedAt: now.toISOString(),
    });
  });

  it('rejects invalid device telemetry', () => {
    expect(() => buildWorkerHeartbeat({ ...device, name: '' }, now)).toThrow('name');
    expect(() => buildWorkerHeartbeat({ ...device, ramBytes: -1 }, now)).toThrow('ramBytes');
  });
});

describe('joinWorkerCluster', () => {
  it('joins a valid QR as worker and stores only the hash credential', async () => {
    const transport = createTransport();
    const store = createInMemorySecureStore();
    const credential = await joinWorkerCluster({
      qrText: makeQr(),
      device,
      transport,
      secureStore: store,
      now,
    });

    expect(transport.calls).toHaveLength(1);
    expect(transport.calls[0]).toMatchObject({
      endpoint: 'http://192.168.1.42:7433',
      sessionId: 'synthetic-session',
      token: syntheticToken,
    });
    expect(transport.calls[0]!.heartbeat).toEqual(buildWorkerHeartbeat(device, now));
    expect(credential).toEqual({
      schema: 1,
      sessionId: 'synthetic-session',
      tokenHash: syntheticHash,
      endpoint: 'http://192.168.1.42:7433',
      joinedAt: now.toISOString(),
    });
    expect(JSON.stringify(credential)).not.toContain(syntheticToken);
    expect(await store.read(CREDENTIAL_KEY)).not.toContain(syntheticToken);
  });

  it.each([
    ['expired', makeQr({ session: { id: 's', kind: 'qr', expiresAt: '2026-11-28T11:00:00Z', tokenHash: syntheticHash } })],
    ['malformed', '{not-json'],
    ['non-LAN', makeQr({ endpoint: 'http://8.8.8.8:7433' })],
  ])('rejects a %s QR with an actionable error and no join attempt', async (_label, qrText) => {
    const transport = createTransport();
    const store = createInMemorySecureStore();
    await expect(
      joinWorkerCluster({ qrText, device, transport, secureStore: store, now }),
    ).rejects.toThrowError(expect.objectContaining({ code: 'invalid_qr' }));
    expect(transport.calls).toHaveLength(0);
    expect(await store.read(CREDENTIAL_KEY)).toBeNull();
  });

  it('hides the raw token in invalid-QR errors', async () => {
    try {
      await joinWorkerCluster({
        qrText: makeQr({ rawToken: '' }),
        device,
        transport: createTransport(),
        secureStore: createInMemorySecureStore(),
        now,
      });
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(WorkerJoinError);
      expect((error as Error).message).not.toContain(syntheticToken);
    }
  });

  it('reports an invalid device without contacting the master', async () => {
    const transport = createTransport();
    await expect(
      joinWorkerCluster({
        qrText: makeQr(),
        device: { ...device, bandwidthMbps: -1 },
        transport,
        secureStore: createInMemorySecureStore(),
        now,
      }),
    ).rejects.toThrowError(expect.objectContaining({ code: 'invalid_device' }));
    expect(transport.calls).toHaveLength(0);
  });

  it('turns a connection failure into an actionable error that hides the token', async () => {
    const transport = createTransport(new Error(`socket failed for ${syntheticToken}`));
    const store = createInMemorySecureStore();
    try {
      await joinWorkerCluster({ qrText: makeQr(), device, transport, secureStore: store, now });
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(WorkerJoinError);
      expect((error as WorkerJoinError).code).toBe('join_failed');
      expect((error as Error).message).toContain('same Wi-Fi');
      expect((error as Error).message).not.toContain(syntheticToken);
    }
    expect(await store.read(CREDENTIAL_KEY)).toBeNull();
  });

  it('reports a keystore failure without losing the join boundary', async () => {
    const transport = createTransport();
    await expect(
      joinWorkerCluster({
        qrText: makeQr(),
        device,
        transport,
        secureStore: createFailingStore(),
        now,
      }),
    ).rejects.toThrowError(expect.objectContaining({ code: 'storage_failed' }));
    expect(transport.calls).toHaveLength(1);
  });
});
