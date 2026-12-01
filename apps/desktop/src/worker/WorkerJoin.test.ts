import { describe, expect, it } from 'vitest';
import {
  createInMemorySecretStore,
  CREDENTIAL_KEY,
  storeCredential,
  type PairingCredential,
  type WindowsSecretStore,
} from './credentialStorage';
import {
  buildWorkerHeartbeat,
  joinWorkerCluster,
  type JoinRequest,
  type JoinTransport,
  type WorkerDeviceInfo,
} from './WorkerJoin';

const now = new Date('2026-11-28T12:00:00.000Z');
const syntheticHash = 'a'.repeat(64);
const syntheticCode = 'synthetic-one-time-code';

const device: WorkerDeviceInfo = {
  deviceId: 'synthetic-windows-1',
  name: 'Synthetic Desktop',
  ramBytes: 16_000_000_000,
  bandwidthMbps: 200,
};

const credential: PairingCredential = {
  schema: 2,
  sessionId: 'synthetic-session',
  tokenHash: syntheticHash,
  endpoint: 'http://192.168.1.42:7433',
  joinedAt: now.toISOString(),
};

function makeOtp(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schema: 2,
    endpoint: 'http://192.168.1.42:7433',
    session: {
      id: 'synthetic-session',
      kind: 'otp',
      expiresAt: '2026-11-28T12:01:00.000Z',
      tokenHash: syntheticHash,
    },
    rawToken: syntheticCode,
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

function createFailingStore(): WindowsSecretStore {
  return {
    unprotect: async () => null,
    protect: async () => {
      throw new Error('synthetic DPAPI unavailable');
    },
    delete: async () => undefined,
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

  it('rejects invalid telemetry', () => {
    expect(() => buildWorkerHeartbeat({ ...device, name: '' }, now)).toThrow('name');
    expect(() => buildWorkerHeartbeat({ ...device, bandwidthMbps: Number.NaN }, now)).toThrow(
      'bandwidthMbps',
    );
  });
});

describe('joinWorkerCluster', () => {
  it('joins a valid OTP as worker and stores only the hash credential', async () => {
    const transport = createTransport();
    const store = createInMemorySecretStore();
    const outcome = await joinWorkerCluster({
      otpText: makeOtp(),
      device,
      transport,
      secureStore: store,
      now,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      return;
    }
    expect(transport.calls).toHaveLength(1);
    expect(transport.calls[0]).toMatchObject({
      endpoint: 'http://192.168.1.42:7433',
      sessionId: 'synthetic-session',
      token: syntheticCode,
    });
    expect(transport.calls[0]!.heartbeat).toEqual(buildWorkerHeartbeat(device, now));
    expect(outcome.credential).toEqual(credential);
    expect(await store.unprotect(CREDENTIAL_KEY)).not.toContain(syntheticCode);
  });

  it.each([
    ['expired', makeOtp({ session: { id: 's', kind: 'otp', expiresAt: '2026-11-28T11:00:00Z', tokenHash: syntheticHash } })],
    ['malformed', '[bad json'],
    ['non-LAN', makeOtp({ endpoint: 'http://8.8.8.8:7433' })],
  ])('rejects an %s OTP with a typed error and no join attempt', async (_label, otpText) => {
    const transport = createTransport();
    const outcome = await joinWorkerCluster({
      otpText,
      device,
      transport,
      secureStore: createInMemorySecretStore(),
      now,
    });
    expect(outcome).toMatchObject({ ok: false, code: 'invalid_otp' });
    expect(transport.calls).toHaveLength(0);
  });

  it('rejects a replayed session already present in secret storage', async () => {
    const transport = createTransport();
    const store = createInMemorySecretStore();
    await storeCredential(store, credential);
    const outcome = await joinWorkerCluster({
      otpText: makeOtp(),
      device,
      transport,
      secureStore: store,
      now,
    });
    expect(outcome).toMatchObject({ ok: false, code: 'replayed_session' });
    expect(transport.calls).toHaveLength(0);
  });

  it('rejects a replayed token hash even under a different session id', async () => {
    const transport = createTransport();
    const store = createInMemorySecretStore();
    await storeCredential(store, { ...credential, sessionId: 'other-session' });
    const outcome = await joinWorkerCluster({
      otpText: makeOtp(),
      device,
      transport,
      secureStore: store,
      now,
    });
    expect(outcome).toMatchObject({ ok: false, code: 'replayed_session' });
    expect(transport.calls).toHaveLength(0);
  });

  it('hides the one-time code in typed errors', async () => {
    const outcome = await joinWorkerCluster({
      otpText: makeOtp({ rawToken: '' }),
      device,
      transport: createTransport(),
      secureStore: createInMemorySecretStore(),
      now,
    });
    expect(JSON.stringify(outcome)).not.toContain(syntheticCode);
  });

  it('reports invalid device telemetry without contacting the master', async () => {
    const transport = createTransport();
    const outcome = await joinWorkerCluster({
      otpText: makeOtp(),
      device: { ...device, ramBytes: -1 },
      transport,
      secureStore: createInMemorySecretStore(),
      now,
    });
    expect(outcome).toMatchObject({ ok: false, code: 'invalid_device' });
    expect(transport.calls).toHaveLength(0);
  });

  it('turns a connection failure into an actionable typed result that hides the code', async () => {
    const transport = createTransport(new Error(`socket failed for ${syntheticCode}`));
    const outcome = await joinWorkerCluster({
      otpText: makeOtp(),
      device,
      transport,
      secureStore: createInMemorySecretStore(),
      now,
    });
    expect(outcome).toMatchObject({ ok: false, code: 'join_failed' });
    if (outcome.ok) {
      return;
    }
    expect(outcome.message).toContain('same network');
    expect(outcome.message).not.toContain(syntheticCode);
  });

  it('reports a Windows secret-storage failure as a typed result', async () => {
    const transport = createTransport();
    const outcome = await joinWorkerCluster({
      otpText: makeOtp(),
      device,
      transport,
      secureStore: createFailingStore(),
      now,
    });
    expect(outcome).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(transport.calls).toHaveLength(1);
  });
});
