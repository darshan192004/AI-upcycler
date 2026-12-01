import { parseWorkerHeartbeat, type WorkerHeartbeat } from '@ai-upcycler/protocol';
import {
  registerDevice,
  type ClusterState,
  type DeviceState,
} from './deviceState';
import {
  consumePairingSession,
  type ConsumePairingCode,
  type PairingRecord,
} from './pairingSession';

export interface MasterJoinRequest {
  sessionId: string;
  /** Presented once by the worker. Never logged, rendered, or persisted. */
  rawToken: string;
  heartbeat: WorkerHeartbeat;
}

export type MasterJoinCode = 'invalid_request' | 'duplicate_device' | ConsumePairingCode;

export type MasterJoinResult =
  | { ok: true; state: ClusterState; device: DeviceState; session: PairingRecord }
  | { ok: false; code: MasterJoinCode; message: string };

const MESSAGES: Record<MasterJoinCode, string> = {
  invalid_request: 'The worker details in this join request are invalid.',
  duplicate_device: 'This device is already paired with the cluster.',
  unknown_session: 'This pairing code is not known to the master.',
  already_consumed: 'This pairing code was already used.',
  revoked: 'This pairing code was revoked. Ask the master for a new one.',
  expired: 'This pairing code has expired. Ask the master for a new one.',
  invalid_token: 'This pairing code is not valid. Ask the master for a new one.',
};

function fail(code: MasterJoinCode): MasterJoinResult {
  return { ok: false, code, message: MESSAGES[code] };
}

/**
 * Pure master-side join step: validate the worker heartbeat, redeem the
 * one-time pairing session, and register the worker in a single state
 * transition. Failures carry only a typed code and a fixed message, so a raw
 * token can never be echoed into state, logs, or UI errors.
 */
export async function handleMasterJoin(
  state: ClusterState,
  request: MasterJoinRequest,
  now: Date = new Date(),
): Promise<MasterJoinResult> {
  let heartbeat: WorkerHeartbeat;
  try {
    heartbeat = parseWorkerHeartbeat(request.heartbeat);
  } catch {
    return fail('invalid_request');
  }
  if (state.devices.some((device) => device.deviceId === heartbeat.deviceId)) {
    return fail('duplicate_device');
  }

  const redeemed = await consumePairingSession({
    sessions: state.sessions,
    sessionId: request.sessionId,
    rawToken: request.rawToken,
    now,
  });
  if (!redeemed.ok) {
    return fail(redeemed.code);
  }

  const device: DeviceState = {
    deviceId: heartbeat.deviceId,
    name: heartbeat.name,
    role: 'worker',
    health: 'healthy',
    ramBytes: heartbeat.ramBytes,
    bandwidthMbps: heartbeat.bandwidthMbps,
    sessionId: redeemed.session.id,
    observedAt: now.toISOString(),
  };
  const registered = registerDevice(
    { ...state, sessions: redeemed.sessions },
    device,
    now,
  );
  if (!registered.ok) {
    return fail('invalid_request');
  }
  return {
    ok: true,
    state: registered.state,
    device,
    session: redeemed.session,
  };
}
