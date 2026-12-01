import type { PairingKind, PairingSession } from '@ai-upcycler/protocol';
import type { ClusterState } from './deviceState';
import { createPairingSession, revokeSession, type PairingRecord } from './pairingSession';

/** Wire formats already accepted by the mobile QR and desktop OTP workers. */
export const MASTER_QR_SCHEMA = 1 as const;
export const MASTER_OTP_SCHEMA = 2 as const;

export type MasterPairingSchema = typeof MASTER_QR_SCHEMA | typeof MASTER_OTP_SCHEMA;

export interface MasterPairingPayload {
  schema: MasterPairingSchema;
  endpoint: string;
  session: PairingSession;
  rawToken: string;
}

export interface CreateMasterPairingInput {
  id: string;
  kind: PairingKind;
  endpoint: string;
  ttlMs: number;
  now?: Date;
}

export interface MasterPairingResult {
  /** Hash-only session safe to persist in cluster state. */
  record: PairingRecord;
  /** Display artifact. Contains the raw token, so show it once and never log or persist it. */
  payload: MasterPairingPayload;
  displayValue: string;
}

export type MasterPairingErrorCode = 'non_lan_endpoint' | 'invalid_id' | 'invalid_ttl';

const MESSAGES: Record<MasterPairingErrorCode, string> = {
  non_lan_endpoint: 'The master endpoint must be a private LAN address with an explicit port.',
  invalid_id: 'A pairing session id is required.',
  invalid_ttl: 'The pairing lifetime must be a positive number of milliseconds.',
};

export class MasterPairingError extends Error {
  readonly code: MasterPairingErrorCode;

  constructor(code: MasterPairingErrorCode) {
    super(MESSAGES[code]);
    this.name = 'MasterPairingError';
    this.code = code;
  }
}

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) {
    return false;
  }
  const bytes: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || (part.length > 1 && part.startsWith('0'))) {
      return false;
    }
    const byte = Number(part);
    if (byte > 255) {
      return false;
    }
    bytes.push(byte);
  }
  const first = bytes[0] ?? -1;
  const second = bytes[1] ?? -1;
  return (
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

function isUniqueLocalIpv6(host: string): boolean {
  return host.includes(':') && /^f[cd][0-9a-f:]+$/i.test(host);
}

/**
 * Validate and canonicalize the master address used in a pairing payload.
 * Mirrors the worker-side LAN rules: HTTP(S), explicit port, no credentials,
 * path, query or hash, and a private IPv4 or unique-local IPv6 host.
 */
export function normalizeMasterEndpoint(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new MasterPairingError('non_lan_endpoint');
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username !== '' ||
    url.password !== '' ||
    url.search !== '' ||
    url.hash !== '' ||
    (url.pathname !== '' && url.pathname !== '/') ||
    url.port === ''
  ) {
    throw new MasterPairingError('non_lan_endpoint');
  }
  const port = Number(url.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new MasterPairingError('non_lan_endpoint');
  }
  const host = url.hostname.replace(/^\[/, '').replace(/\]$/, '');
  if (!isPrivateIpv4(host) && !isUniqueLocalIpv6(host)) {
    throw new MasterPairingError('non_lan_endpoint');
  }
  return `${url.protocol}//${url.host}`;
}

/** Opaque, non-secret session id used only to look up the stored hash. */
export function createPairingId(prefix: string): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return `${prefix}-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Create a one-time master pairing artifact. The returned `displayValue`
 * includes the raw token and is the only place it is exposed; callers persist
 * only `record` so the token cannot be recovered from cluster state.
 */
export async function createMasterPairing(
  input: CreateMasterPairingInput,
): Promise<MasterPairingResult> {
  if (input.id.length === 0) {
    throw new MasterPairingError('invalid_id');
  }
  if (!Number.isFinite(input.ttlMs) || input.ttlMs <= 0) {
    throw new MasterPairingError('invalid_ttl');
  }
  const endpoint = normalizeMasterEndpoint(input.endpoint);
  const created = await createPairingSession({
    id: input.id,
    kind: input.kind,
    ttlMs: input.ttlMs,
    now: input.now,
  });
  const session: PairingSession = {
    id: created.record.id,
    kind: created.record.kind,
    expiresAt: created.record.expiresAt,
    tokenHash: created.record.tokenHash,
  };
  const payload: MasterPairingPayload = {
    schema: input.kind === 'qr' ? MASTER_QR_SCHEMA : MASTER_OTP_SCHEMA,
    endpoint,
    session,
    rawToken: created.rawToken,
  };
  return {
    record: created.record,
    payload,
    displayValue: JSON.stringify(payload),
  };
}

/**
 * Persist a newly displayed code. Any still-live code of the same kind is
 * revoked so only the current display value can be redeemed.
 */
export function registerMasterPairingSession(
  state: ClusterState,
  record: PairingRecord,
  now: Date = new Date(),
): ClusterState {
  const sessions = state.sessions.map((session) =>
    session.kind === record.kind &&
    session.consumedAt === undefined &&
    session.revokedAt === undefined
      ? revokeSession(session, now)
      : session,
  );
  return { ...state, sessions: [...sessions, record] };
}
