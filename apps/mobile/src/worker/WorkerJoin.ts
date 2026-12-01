import { parseWorkerHeartbeat, type WorkerHeartbeat } from '../protocol';
import { storeCredential, type PairingCredential, type SecureStore } from './credentialStorage';
import { QrValidationError, parseScannedQr, type ScannedQrPayload } from './qrPayload';

export interface WorkerDeviceInfo {
  deviceId: string;
  name: string;
  ramBytes: number;
  bandwidthMbps: number;
}

export interface JoinRequest {
  endpoint: string;
  sessionId: string;
  /** One-time pairing token. Never logged, rendered, or persisted. */
  token: string;
  heartbeat: WorkerHeartbeat;
}

export interface JoinTransport {
  join(request: JoinRequest): Promise<void>;
}

export interface JoinWorkerInput {
  qrText: string;
  device: WorkerDeviceInfo;
  transport: JoinTransport;
  secureStore: SecureStore;
  now?: Date;
}

export type WorkerJoinErrorCode = 'invalid_qr' | 'invalid_device' | 'join_failed' | 'storage_failed';

export class WorkerJoinError extends Error {
  readonly code: WorkerJoinErrorCode;

  constructor(code: WorkerJoinErrorCode, message: string) {
    super(message);
    this.name = 'WorkerJoinError';
    this.code = code;
  }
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

export async function joinWorkerCluster(input: JoinWorkerInput): Promise<PairingCredential> {
  const now = input.now ?? new Date();

  let payload: ScannedQrPayload;
  try {
    payload = parseScannedQr(input.qrText, now);
  } catch (error) {
    throw new WorkerJoinError(
      'invalid_qr',
      error instanceof QrValidationError
        ? error.message
        : 'This pairing code could not be validated.',
    );
  }

  let heartbeat: WorkerHeartbeat;
  try {
    heartbeat = buildWorkerHeartbeat(input.device, now);
  } catch {
    throw new WorkerJoinError(
      'invalid_device',
      'Device details are missing. Check the device name and network speed settings.',
    );
  }

  try {
    await input.transport.join({
      endpoint: payload.endpoint,
      sessionId: payload.session.id,
      token: payload.rawToken,
      heartbeat,
    });
  } catch {
    throw new WorkerJoinError(
      'join_failed',
      'Could not reach the master on the local network. Check that both devices are on the same Wi-Fi and try again.',
    );
  }

  const credential: PairingCredential = {
    schema: 1,
    sessionId: payload.session.id,
    tokenHash: payload.session.tokenHash,
    endpoint: payload.endpoint,
    joinedAt: now.toISOString(),
  };
  try {
    await storeCredential(input.secureStore, credential);
  } catch {
    throw new WorkerJoinError(
      'storage_failed',
      'Joined the cluster, but the credential could not be saved securely. Try pairing again.',
    );
  }
  return credential;
}
