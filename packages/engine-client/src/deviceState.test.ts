import { describe, expect, it } from 'vitest';
import type { PairingRecord } from './pairingSession';
import { sha256Hex, verifyToken } from './pairingSession';
import {
  applyRemoteRemoval,
  applyRoleTransition,
  createClusterState,
  listDevices,
  planRoleTransition,
  registerDevice,
  switchDeviceRole,
  unpairDevice,
  type ClusterState,
  type DeviceState,
  type RuntimeController,
  type RuntimePlan,
} from './deviceState';

const now = new Date('2026-11-28T12:00:00.000Z');
const syntheticHash = 'a'.repeat(64);

function makeSession(id: string, tokenHash: string = syntheticHash): PairingRecord {
  return {
    id,
    kind: 'otp',
    expiresAt: '2026-11-28T12:05:00.000Z',
    tokenHash,
  };
}

function makeDevice(overrides: Record<string, unknown> = {}): DeviceState {
  const base: DeviceState = {
    deviceId: 'dev-1',
    name: 'Synthetic Phone',
    role: 'worker',
    health: 'healthy',
    ramBytes: 4_000_000_000,
    bandwidthMbps: 80,
    sessionId: 'session-1',
    observedAt: now.toISOString(),
  };
  return { ...base, ...overrides } as DeviceState;
}

function makeState(): ClusterState {
  return { devices: [makeDevice()], sessions: [makeSession('session-1')] };
}

function createController(): RuntimeController & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    unload: async (role: string): Promise<void> => {
      calls.push(`unload:${role}`);
    },
    restart: async (role: string): Promise<void> => {
      calls.push(`restart:${role}`);
    },
  };
}

describe('listDevices', () => {
  it('exposes name, role, health, RAM and bandwidth in a deterministic order', () => {
    const state = makeState();
    state.devices.push(
      makeDevice({
        deviceId: 'dev-2',
        name: 'Alpha Desktop',
        role: 'master',
        health: 'degraded',
        ramBytes: 16_000_000_000,
        bandwidthMbps: 200,
        sessionId: 'session-2',
      }),
    );
    state.sessions.push(makeSession('session-2'));

    expect(listDevices(state)).toEqual([
      {
        deviceId: 'dev-2',
        name: 'Alpha Desktop',
        role: 'master',
        health: 'degraded',
        ramBytes: 16_000_000_000,
        bandwidthMbps: 200,
      },
      {
        deviceId: 'dev-1',
        name: 'Synthetic Phone',
        role: 'worker',
        health: 'healthy',
        ramBytes: 4_000_000_000,
        bandwidthMbps: 80,
      },
    ]);
  });

  it('never exposes session ids or token hashes', () => {
    expect(JSON.stringify(listDevices(makeState()))).not.toContain('session-1');
    expect(JSON.stringify(listDevices(makeState()))).not.toContain(syntheticHash);
  });
});

describe('planRoleTransition', () => {
  it.each<[DeviceState['role'], DeviceState['role'], RuntimePlan]>([
    ['master', 'worker', { unload: ['master'], restart: ['worker'] }],
    ['worker', 'master', { unload: ['worker'], restart: ['master'] }],
    ['worker', 'off', { unload: ['worker'], restart: [] }],
    ['off', 'master', { unload: [], restart: ['master'] }],
    ['off', 'off', { unload: [], restart: [] }],
    ['worker', 'worker', { unload: [], restart: [] }],
  ])('unloads %s and restarts %s correctly', (from, to, expected) => {
    expect(planRoleTransition(from, to)).toEqual(expected);
  });
});

describe('applyRoleTransition', () => {
  it('calls unload before restart on the injected runtime controller', async () => {
    const controller = createController();
    await applyRoleTransition(controller, { unload: ['worker'], restart: ['master'] });
    expect(controller.calls).toEqual(['unload:worker', 'restart:master']);
  });
});

describe('switchDeviceRole', () => {
  it('updates the device role and returns the runtime transition plan', () => {
    const state = makeState();
    const result = switchDeviceRole(state, 'dev-1', 'master', now);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.transition).toEqual({ unload: ['worker'], restart: ['master'] });
    expect(result.state.devices[0]?.role).toBe('master');
    expect(state.devices[0]?.role).toBe('worker');
  });

  it('rejects an unknown device with a typed error and no mutation', () => {
    const state = makeState();
    const result = switchDeviceRole(state, 'missing', 'master', now);
    expect(result).toMatchObject({ ok: false, code: 'unknown_device' });
    expect(state.devices[0]?.role).toBe('worker');
  });
});

describe('unpairDevice', () => {
  it('revokes the token, removes the device, and returns the worker-side removal command', async () => {
    const tokenHash = await sha256Hex('synthetic-one-time-token');
    const state = makeState();
    state.sessions = [makeSession('session-1', tokenHash)];
    const before = await verifyToken(state.sessions[0]!, 'synthetic-one-time-token', now);
    expect(before).toBe(true);

    const result = unpairDevice(state, 'dev-1', now);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.revokedSessionId).toBe('session-1');
    expect(result.removal).toEqual({
      type: 'device_removed',
      deviceId: 'dev-1',
      sessionId: 'session-1',
    });
    expect(result.state.devices).toHaveLength(0);
    expect(result.state.sessions[0]?.revokedAt).toBe(now.toISOString());
    expect(await verifyToken(result.state.sessions[0]!, 'synthetic-one-time-token', now)).toBe(
      false,
    );
  });

  it('rejects an unknown device with a typed error', () => {
    expect(unpairDevice(makeState(), 'missing', now)).toMatchObject({
      ok: false,
      code: 'unknown_device',
    });
  });

  it('rejects a device with no matching pairing session', () => {
    const state = makeState();
    state.sessions = [];
    expect(unpairDevice(state, 'dev-1', now)).toMatchObject({
      ok: false,
      code: 'missing_session',
    });
  });
});

describe('applyRemoteRemoval', () => {
  it('removes the matching device and session on the worker side', () => {
    const state = makeState();
    const result = applyRemoteRemoval(state, {
      type: 'device_removed',
      deviceId: 'dev-1',
      sessionId: 'session-1',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.state.devices).toHaveLength(0);
    expect(result.state.sessions).toHaveLength(0);
    expect(state.devices).toHaveLength(1);
  });

  it('fails closed when the command session does not match the stored device', () => {
    const state = makeState();
    const result = applyRemoteRemoval(state, {
      type: 'device_removed',
      deviceId: 'dev-1',
      sessionId: 'different-session',
    });
    expect(result).toMatchObject({ ok: false, code: 'invalid_removal' });
    expect(state.devices).toHaveLength(1);
    expect(state.sessions).toHaveLength(1);
  });
});

describe('registerDevice', () => {
  it('adds a validated device with an observed time', () => {
    const result = registerDevice(createClusterState(), makeDevice(), now);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.state.devices[0]).toEqual(makeDevice());
  });

  it.each([
    ['name', { name: '' }],
    ['role', { role: 'superuser' }],
    ['health', { health: 'unknown' }],
    ['ramBytes', { ramBytes: -1 }],
    ['bandwidthMbps', { bandwidthMbps: Number.NaN }],
    ['sessionId', { sessionId: '' }],
    ['deviceId', { deviceId: '' }],
  ])('rejects invalid %s telemetry', (_label, overrides) => {
    const result = registerDevice(createClusterState(), makeDevice(overrides), now);
    expect(result).toMatchObject({ ok: false, code: 'invalid_device' });
  });
});
