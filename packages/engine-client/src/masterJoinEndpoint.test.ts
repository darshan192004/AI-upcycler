import { describe, expect, it } from 'vitest';
import { parseOtpPayload } from '../../../apps/desktop/src/worker/otpPayload';
import { createClusterState } from './deviceState';
import {
  createLiveMasterJoinEndpoint,
  createMasterJoinEndpoint,
  type MasterJoinStateSource,
} from './masterJoinEndpoint';
import { createMasterPairing, registerMasterPairingSession } from './masterPairing';

const now = new Date('2026-11-29T12:00:00.000Z');

const heartbeat = {
  deviceId: 'desktop-1',
  name: 'Laptop',
  role: 'worker' as const,
  ramBytes: 8_000_000_000,
  bandwidthMbps: 540,
  observedAt: '2026-11-29T12:00:00.000Z',
};

async function seededEndpoint() {
  const pairing = await createMasterPairing({
    id: 'endpoint-session',
    kind: 'otp',
    endpoint: 'http://192.168.1.24:1420',
    ttlMs: 60_000,
    now,
  });
  const state = registerMasterPairingSession(createClusterState(), pairing.record, now);
  return {
    endpoint: createMasterJoinEndpoint(state, now),
    rawToken: pairing.payload.rawToken,
  };
}

describe('master join endpoint', () => {
  it('commits the joined device to the state it exposes', async () => {
    const { endpoint, rawToken } = await seededEndpoint();

    const result = await endpoint.join({
      sessionId: 'endpoint-session',
      rawToken,
      heartbeat,
    });

    expect(result.ok).toBe(true);
    expect(endpoint.getState().devices).toHaveLength(1);
    expect(endpoint.getState().devices[0]?.deviceId).toBe('desktop-1');
    expect(endpoint.getState().sessions[0]?.consumedAt).toBe(now.toISOString());
  });

  it('does not mutate state on a replay from a different device', async () => {
    const { endpoint, rawToken } = await seededEndpoint();
    const first = await endpoint.join({
      sessionId: 'endpoint-session',
      rawToken,
      heartbeat,
    });
    expect(first.ok).toBe(true);

    const replay = await endpoint.join({
      sessionId: 'endpoint-session',
      rawToken,
      heartbeat: { ...heartbeat, deviceId: 'desktop-2' },
    });

    expect(replay).toMatchObject({ ok: false, code: 'already_consumed' });
    expect(endpoint.getState().devices).toHaveLength(1);
    expect(endpoint.getState().devices[0]?.deviceId).toBe('desktop-1');
  });

  it('leaves the session live after a wrong token', async () => {
    const { endpoint } = await seededEndpoint();

    const result = await endpoint.join({
      sessionId: 'endpoint-session',
      rawToken: 'wrong-token',
      heartbeat,
    });

    expect(result).toMatchObject({ ok: false, code: 'invalid_token' });
    expect(endpoint.getState().devices).toHaveLength(0);
    expect(endpoint.getState().sessions[0]?.consumedAt).toBeUndefined();
  });

  it('redeems a payload produced by the master and parsed by the desktop worker', async () => {
    const pairing = await createMasterPairing({
      id: 'interop-session',
      kind: 'otp',
      endpoint: 'http://10.0.0.8:9000',
      ttlMs: 60_000,
      now,
    });
    const parsed = parseOtpPayload(pairing.displayValue, now);
    const endpoint = createMasterJoinEndpoint(
      registerMasterPairingSession(createClusterState(), pairing.record, now),
      now,
    );

    const result = await endpoint.join({
      sessionId: parsed.session.id,
      rawToken: parsed.rawToken,
      heartbeat,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.device.deviceId).toBe('desktop-1');
      expect(result.state.sessions[0]?.consumedAt).toBe(now.toISOString());
    }
    expect(JSON.stringify(endpoint.getState())).not.toContain(parsed.rawToken);
  });
});

function liveSource(initial = createClusterState()): MasterJoinStateSource & {
  commits: Parameters<MasterJoinStateSource['commitState']>[0][];
} {
  let state = initial;
  const commits: Parameters<MasterJoinStateSource['commitState']>[0][] = [];
  return {
    commits,
    getState: (): ReturnType<MasterJoinStateSource['getState']> => state,
    commitState: (next): void => {
      state = next;
      commits.push(next);
    },
  };
}

describe('live master join endpoint', () => {
  it('redeems a pairing code registered after the endpoint was created', async () => {
    const source = liveSource();
    const endpoint = createLiveMasterJoinEndpoint(source);
    const pairing = await createMasterPairing({
      id: 'late-session',
      kind: 'otp',
      endpoint: 'http://192.168.1.24:1420',
      ttlMs: 60_000,
      now,
    });
    source.commitState(registerMasterPairingSession(source.getState(), pairing.record, now));

    const result = await endpoint.join(
      {
        sessionId: 'late-session',
        rawToken: pairing.payload.rawToken,
        heartbeat,
      },
      now,
    );

    expect(result.ok).toBe(true);
    expect(source.commits).toHaveLength(2);
    expect(source.getState().devices[0]?.deviceId).toBe('desktop-1');
  });

  it('does not commit a rejected join', async () => {
    const source = liveSource();
    const endpoint = createLiveMasterJoinEndpoint(source);

    const result = await endpoint.join({
      sessionId: 'missing-session',
      rawToken: 'wrong-token',
      heartbeat,
    });

    expect(result).toMatchObject({ ok: false, code: 'unknown_session' });
    expect(source.commits).toHaveLength(0);
    expect(source.getState().devices).toHaveLength(0);
  });

  it('does not commit an invalid heartbeat', async () => {
    const source = liveSource();
    const endpoint = createLiveMasterJoinEndpoint(source);

    const result = await endpoint.join({
      sessionId: 'any-session',
      rawToken: 'any-token',
      heartbeat: { ...heartbeat, deviceId: '' },
    });

    expect(result).toMatchObject({ ok: false, code: 'invalid_request' });
    expect(source.commits).toHaveLength(0);
  });
});
