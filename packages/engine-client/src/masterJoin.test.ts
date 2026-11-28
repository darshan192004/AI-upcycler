import { describe, expect, it } from 'vitest';
import { createClusterState } from './deviceState';
import {
  createMasterPairing,
  registerMasterPairingSession,
} from './masterPairing';
import { handleMasterJoin } from './masterJoin';
import { revokeSession } from './pairingSession';

const now = new Date('2026-11-29T11:00:00.000Z');

const heartbeat = {
  deviceId: 'phone-1',
  name: 'Pixel',
  role: 'worker' as const,
  ramBytes: 4_000_000_000,
  bandwidthMbps: 320,
  observedAt: '2026-11-29T11:00:00.000Z',
};

async function seededState() {
  const pairing = await createMasterPairing({
    id: 'join-session',
    kind: 'otp',
    endpoint: 'http://192.168.1.24:1420',
    ttlMs: 60_000,
    now,
  });
  return {
    rawToken: pairing.payload.rawToken,
    state: registerMasterPairingSession(createClusterState(), pairing.record, now),
  };
}

describe('master join handler', () => {
  it('consumes the code and registers the worker in one state transition', async () => {
    const { state, rawToken } = await seededState();

    const result = await handleMasterJoin(
      state,
      { sessionId: 'join-session', rawToken, heartbeat },
      now,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.state.devices).toHaveLength(1);
    expect(result.state.devices[0]).toMatchObject({
      deviceId: 'phone-1',
      name: 'Pixel',
      role: 'worker',
      sessionId: 'join-session',
    });
    expect(result.state.sessions[0]?.consumedAt).toBe(now.toISOString());
    expect(JSON.stringify(result)).not.toContain(rawToken);
  });

  it('rejects a replay without changing state', async () => {
    const { state, rawToken } = await seededState();
    const first = await handleMasterJoin(
      state,
      { sessionId: 'join-session', rawToken, heartbeat },
      now,
    );
    if (!first.ok) {
      throw new Error('first join should succeed');
    }

    const replay = await handleMasterJoin(
      first.state,
      { sessionId: 'join-session', rawToken, heartbeat },
      now,
    );

    expect(replay).toMatchObject({ ok: false, code: 'duplicate_device' });
    expect(JSON.stringify(first.state)).not.toContain(rawToken);
  });

  it('rejects a replayed code even from a different device id', async () => {
    const { state, rawToken } = await seededState();
    const first = await handleMasterJoin(
      state,
      { sessionId: 'join-session', rawToken, heartbeat },
      now,
    );
    if (!first.ok) {
      throw new Error('first join should succeed');
    }

    const replay = await handleMasterJoin(
      first.state,
      {
        sessionId: 'join-session',
        rawToken,
        heartbeat: { ...heartbeat, deviceId: 'phone-2' },
      },
      now,
    );

    expect(replay).toMatchObject({ ok: false, code: 'already_consumed' });
    expect(first.state.devices).toHaveLength(1);
  });

  it('rejects a wrong token without registering a device or consuming the session', async () => {
    const { state } = await seededState();

    const result = await handleMasterJoin(
      state,
      { sessionId: 'join-session', rawToken: 'wrong-token', heartbeat },
      now,
    );

    expect(result).toMatchObject({ ok: false, code: 'invalid_token' });
    expect(state.devices).toHaveLength(0);
    expect(state.sessions[0]?.consumedAt).toBeUndefined();
  });

  it('rejects an unknown session id', async () => {
    const { state, rawToken } = await seededState();
    const result = await handleMasterJoin(
      state,
      { sessionId: 'missing', rawToken, heartbeat },
      now,
    );
    expect(result).toMatchObject({ ok: false, code: 'unknown_session' });
  });

  it('rejects an expired session', async () => {
    const { state, rawToken } = await seededState();
    const result = await handleMasterJoin(
      state,
      { sessionId: 'join-session', rawToken, heartbeat },
      new Date('2026-11-29T11:01:00.000Z'),
    );
    expect(result).toMatchObject({ ok: false, code: 'expired' });
  });

  it('rejects a revoked session', async () => {
    const { state, rawToken } = await seededState();
    const revokedState = {
      ...state,
      sessions: state.sessions.map((session) => revokeSession(session, now)),
    };
    const result = await handleMasterJoin(
      revokedState,
      { sessionId: 'join-session', rawToken, heartbeat },
      now,
    );
    expect(result).toMatchObject({ ok: false, code: 'revoked' });
  });

  it('rejects a malformed heartbeat before consuming the code', async () => {
    const { state, rawToken } = await seededState();
    const result = await handleMasterJoin(
      state,
      {
        sessionId: 'join-session',
        rawToken,
        heartbeat: { ...heartbeat, role: 'master' } as unknown as typeof heartbeat,
      },
      now,
    );
    expect(result).toMatchObject({ ok: false, code: 'invalid_request' });
    expect(state.sessions[0]?.consumedAt).toBeUndefined();
  });

  it('rejects a device that is already paired', async () => {
    const { state, rawToken } = await seededState();
    const withDevice = await handleMasterJoin(
      state,
      { sessionId: 'join-session', rawToken, heartbeat },
      now,
    );
    if (!withDevice.ok) {
      throw new Error('first join should succeed');
    }
    const second = await createMasterPairing({
      id: 'second-session',
      kind: 'otp',
      endpoint: 'http://192.168.1.24:1420',
      ttlMs: 60_000,
      now,
    });
    const withSecondCode = registerMasterPairingSession(
      withDevice.state,
      second.record,
      now,
    );
    const result = await handleMasterJoin(
      withSecondCode,
      { sessionId: 'second-session', rawToken: second.payload.rawToken, heartbeat },
      now,
    );
    expect(result).toMatchObject({ ok: false, code: 'duplicate_device' });
    expect(withSecondCode.sessions.find((session) => session.id === 'second-session')?.consumedAt).toBeUndefined();
  });

  it('never echoes a raw token in a failure message', async () => {
    const { state, rawToken } = await seededState();
    const result = await handleMasterJoin(
      state,
      { sessionId: 'join-session', rawToken: `${rawToken}-tampered`, heartbeat },
      now,
    );
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(rawToken);
  });
});
