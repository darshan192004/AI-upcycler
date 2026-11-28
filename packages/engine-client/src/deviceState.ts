import type { DeviceRole } from '@ai-upcycler/protocol';
import { revokeSession, type PairingRecord } from './pairingSession';

export type DeviceHealth = 'healthy' | 'degraded' | 'offline';

export interface DeviceState {
  deviceId: string;
  name: string;
  role: DeviceRole;
  health: DeviceHealth;
  ramBytes: number;
  bandwidthMbps: number;
  sessionId: string;
  observedAt: string;
}

export interface DeviceView {
  deviceId: string;
  name: string;
  role: DeviceRole;
  health: DeviceHealth;
  ramBytes: number;
  bandwidthMbps: number;
}

export interface ClusterState {
  devices: DeviceState[];
  sessions: PairingRecord[];
}

export interface RuntimePlan {
  unload: DeviceRole[];
  restart: DeviceRole[];
}

export interface RuntimeController {
  unload(role: DeviceRole): Promise<void>;
  restart(role: DeviceRole): Promise<void>;
}

export interface DeviceRemovalCommand {
  type: 'device_removed';
  deviceId: string;
  sessionId: string;
}

export type RegisterDeviceResult =
  | { ok: true; state: ClusterState }
  | { ok: false; code: 'invalid_device'; message: string };

export type RoleSwitchResult =
  | { ok: true; state: ClusterState; transition: RuntimePlan }
  | { ok: false; code: 'unknown_device'; message: string };

export type UnpairResult =
  | { ok: true; state: ClusterState; revokedSessionId: string; removal: DeviceRemovalCommand }
  | { ok: false; code: 'unknown_device' | 'missing_session'; message: string };

export type ApplyRemovalResult =
  | { ok: true; state: ClusterState }
  | { ok: false; code: 'invalid_removal'; message: string };

const MESSAGES = {
  invalid_device: 'Device details are invalid. Check the name, role, and telemetry.',
  unknown_device: 'That device is not paired with this cluster.',
  missing_session: 'That device has no pairing session to revoke.',
  invalid_removal: 'The device removal command does not match this device.',
} as const;

const ROLES: readonly DeviceRole[] = ['master', 'worker', 'off'];
const HEALTHS: readonly DeviceHealth[] = ['healthy', 'degraded', 'offline'];

function isDeviceState(value: unknown): value is DeviceState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.deviceId === 'string' &&
    candidate.deviceId.length > 0 &&
    typeof candidate.name === 'string' &&
    candidate.name.length > 0 &&
    ROLES.includes(candidate.role as DeviceRole) &&
    HEALTHS.includes(candidate.health as DeviceHealth) &&
    typeof candidate.ramBytes === 'number' &&
    Number.isFinite(candidate.ramBytes) &&
    candidate.ramBytes >= 0 &&
    typeof candidate.bandwidthMbps === 'number' &&
    Number.isFinite(candidate.bandwidthMbps) &&
    candidate.bandwidthMbps >= 0 &&
    typeof candidate.sessionId === 'string' &&
    candidate.sessionId.length > 0 &&
    typeof candidate.observedAt === 'string' &&
    Number.isFinite(Date.parse(candidate.observedAt))
  );
}

export function createClusterState(): ClusterState {
  return { devices: [], sessions: [] };
}

export function registerDevice(
  state: ClusterState,
  device: DeviceState,
  now: Date = new Date(),
): RegisterDeviceResult {
  const validated: DeviceState = { ...device, observedAt: now.toISOString() };
  if (!isDeviceState(validated)) {
    return { ok: false, code: 'invalid_device', message: MESSAGES.invalid_device };
  }
  return { ok: true, state: { ...state, devices: [...state.devices, validated] } };
}

export function listDevices(state: ClusterState): DeviceView[] {
  return state.devices
    .map((device) => ({
      deviceId: device.deviceId,
      name: device.name,
      role: device.role,
      health: device.health,
      ramBytes: device.ramBytes,
      bandwidthMbps: device.bandwidthMbps,
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.deviceId.localeCompare(b.deviceId));
}

export function planRoleTransition(from: DeviceRole, to: DeviceRole): RuntimePlan {
  if (from === to) {
    return { unload: [], restart: [] };
  }
  return {
    unload: from === 'off' ? [] : [from],
    restart: to === 'off' ? [] : [to],
  };
}

export async function applyRoleTransition(
  controller: RuntimeController,
  plan: RuntimePlan,
): Promise<void> {
  for (const role of plan.unload) {
    await controller.unload(role);
  }
  for (const role of plan.restart) {
    await controller.restart(role);
  }
}

export function switchDeviceRole(
  state: ClusterState,
  deviceId: string,
  role: DeviceRole,
  _now: Date = new Date(),
): RoleSwitchResult {
  const index = state.devices.findIndex((device) => device.deviceId === deviceId);
  if (index === -1) {
    return { ok: false, code: 'unknown_device', message: MESSAGES.unknown_device };
  }
  const from = state.devices[index]!.role;
  const transition = planRoleTransition(from, role);
  const devices = state.devices.map((device, position) =>
    position === index ? { ...device, role } : device,
  );
  return { ok: true, state: { ...state, devices }, transition };
}

export function unpairDevice(
  state: ClusterState,
  deviceId: string,
  now: Date = new Date(),
): UnpairResult {
  const device = state.devices.find((candidate) => candidate.deviceId === deviceId);
  if (device === undefined) {
    return { ok: false, code: 'unknown_device', message: MESSAGES.unknown_device };
  }
  const session = state.sessions.find((candidate) => candidate.id === device.sessionId);
  if (session === undefined) {
    return { ok: false, code: 'missing_session', message: MESSAGES.missing_session };
  }
  return {
    ok: true,
    state: {
      devices: state.devices.filter((candidate) => candidate.deviceId !== deviceId),
      sessions: state.sessions.map((candidate) =>
        candidate.id === session.id ? revokeSession(candidate, now) : candidate,
      ),
    },
    revokedSessionId: session.id,
    removal: { type: 'device_removed', deviceId, sessionId: session.id },
  };
}

export function applyRemoteRemoval(
  state: ClusterState,
  command: DeviceRemovalCommand,
): ApplyRemovalResult {
  const device = state.devices.find((candidate) => candidate.deviceId === command.deviceId);
  if (
    command.type !== 'device_removed' ||
    device === undefined ||
    device.sessionId !== command.sessionId
  ) {
    return { ok: false, code: 'invalid_removal', message: MESSAGES.invalid_removal };
  }
  return {
    ok: true,
    state: {
      devices: state.devices.filter((candidate) => candidate.deviceId !== command.deviceId),
      sessions: state.sessions.filter((candidate) => candidate.id !== command.sessionId),
    },
  };
}
