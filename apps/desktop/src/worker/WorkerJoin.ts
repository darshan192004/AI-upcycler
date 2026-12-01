import { parseWorkerHeartbeat, type WorkerHeartbeat } from '../protocol';
import {
  readCredential,
  storeCredential,
  type PairingCredential,
  type WindowsSecretStore,
} from './credentialStorage';
import { OtpValidationError, parseOtpPayload, type OtpPayload } from './otpPayload';

export interface WorkerDeviceInfo {
  deviceId: string;
  name: string;
  ramBytes: number;
  bandwidthMbps: number;
}

export interface JoinRequest {
  endpoint: string;
  sessionId: string;
  /** One-time pairing code. Never logged, rendered, or persisted. */
  token: string;
  heartbeat: WorkerHeartbeat;
}

export interface JoinTransport {
  join(request: JoinRequest): Promise<void>;
}

export interface JoinWorkerInput {
  otpText: string;
  device: WorkerDeviceInfo;
  transport: JoinTransport;
  secureStore: WindowsSecretStore;
  now?: Date;
}

export type JoinErrorCode =
  | 'invalid_otp'
  | 'replayed_session'
  | 'invalid_device'
  | 'join_failed'
  | 'storage_failed';

export type JoinOutcome =
  | { ok: true; credential: PairingCredential }
  | { ok: false; code: JoinErrorCode; message: string };

const MESSAGES = {
  replayed_session: 'This one-time code has already been used. Ask the master for a new code.',
  invalid_device:
    'Device details are missing. Check the device name and network speed settings.',
  join_failed:
    'Could not reach the master on the local network. Check that both devices are on the same network and try again.',
  storage_failed:
    'Joined the cluster, but the credential could not be saved securely. Try pairing again.',
} as const;

function failure(code: JoinErrorCode, message: string): JoinOutcome {
  return { ok: false, code, message };
}

export function buildWorkerHeartbeat(
  device: WorkerDeviceInfo,
  now: Date = new Date(),
): WorkerHeartbeat {
  return parseWorkerHeartbeat({
    deviceId: device.deviceId,
    name: device.name,
    role: 'worker',
    ramBytes: device.ramBytes,
    bandwidthMbps: device.bandwidthMbps,
    observedAt: now.toISOString(),
  });
}

export async function joinWorkerCluster(input: JoinWorkerInput): Promise<JoinOutcome> {
  const now = input.now ?? new Date();

  let payload: OtpPayload;
  try {
    payload = parseOtpPayload(input.otpText, now);
  } catch (error) {
    return failure(
      'invalid_otp',
      error instanceof OtpValidationError
        ? error.message
        : 'This one-time code could not be validated.',
    );
  }

  let heartbeat: WorkerHeartbeat;
  try {
    heartbeat = buildWorkerHeartbeat(input.device, now);
  } catch {
    return failure('invalid_device', MESSAGES.invalid_device);
  }

  // Replay guard: a stored session id or token hash means this code was used.
  let existing: PairingCredential | null;
  try {
    existing = await readCredential(input.secureStore);
  } catch {
    return failure('storage_failed', MESSAGES.storage_failed);
  }
  if (
    existing !== null &&
    (existing.sessionId === payload.session.id || existing.tokenHash === payload.session.tokenHash)
  ) {
    return failure('replayed_session', MESSAGES.replayed_session);
  }

  try {
    await input.transport.join({
      endpoint: payload.endpoint,
      sessionId: payload.session.id,
      token: payload.rawToken,
      heartbeat,
    });
  } catch {
    return failure('join_failed', MESSAGES.join_failed);
  }

  const credential: PairingCredential = {
    schema: 2,
    sessionId: payload.session.id,
    tokenHash: payload.session.tokenHash,
    endpoint: payload.endpoint,
    joinedAt: now.toISOString(),
  };
  try {
    await storeCredential(input.secureStore, credential);
  } catch {
    return failure('storage_failed', MESSAGES.storage_failed);
  }
  return { ok: true, credential };
}
