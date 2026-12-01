import type { PairingKind, PairingSession } from '@ai-upcycler/protocol';

export interface PairingRecord extends PairingSession {
  /** Set when the master explicitly revokes the session (for example, unpair). */
  revokedAt?: string;
  /** Set when a worker redeems the one-time code. Never persisted with a raw token. */
  consumedAt?: string;
}

export interface CreatePairingInput {
  id: string;
  kind: PairingKind;
  ttlMs: number;
  now?: Date;
}

export interface CreatedPairing {
  record: PairingRecord;
  rawToken: string;
}

export function isExpired(session: PairingSession, now: Date = new Date()): boolean {
  const expiresAt = Date.parse(session.expiresAt);
  if (!Number.isFinite(expiresAt)) {
    return true;
  }
  return now.getTime() >= expiresAt;
}

export function revokeSession(session: PairingRecord, now: Date = new Date()): PairingRecord {
  return { ...session, revokedAt: now.toISOString() };
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomTokenHex(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function createPairingSession(input: CreatePairingInput): Promise<CreatedPairing> {
  if (input.id.length === 0) {
    throw new Error('id must be non-empty');
  }
  if (!Number.isFinite(input.ttlMs) || input.ttlMs <= 0) {
    throw new Error('ttlMs must be positive');
  }
  const now = input.now ?? new Date();
  const rawToken = randomTokenHex();
  const tokenHash = await sha256Hex(rawToken);
  return {
    record: {
      id: input.id,
      kind: input.kind,
      expiresAt: new Date(now.getTime() + input.ttlMs).toISOString(),
      tokenHash,
    },
    rawToken,
  };
}

export async function verifyToken(
  session: PairingRecord,
  rawToken: string,
  now: Date = new Date(),
): Promise<boolean> {
  if (
    session.revokedAt !== undefined ||
    session.consumedAt !== undefined ||
    isExpired(session, now)
  ) {
    return false;
  }
  return (await sha256Hex(rawToken)) === session.tokenHash;
}

export type ConsumePairingCode =
  | 'unknown_session'
  | 'already_consumed'
  | 'revoked'
  | 'expired'
  | 'invalid_token';

export interface ConsumePairingInput {
  sessions: readonly PairingRecord[];
  sessionId: string;
  rawToken: string;
  now?: Date;
}

export type ConsumePairingResult =
  | { ok: true; sessions: PairingRecord[]; session: PairingRecord }
  | { ok: false; code: ConsumePairingCode };

/**
 * Master-side authoritative redemption: verify the presented token against the
 * stored hash and return a session list with that session consumed in the same
 * call, so the caller persists one decision. Replays, revoked and expired
 * sessions are rejected without changing any session. Failure results carry
 * only a typed code, so a raw token is never echoed into state or errors.
 */
export async function consumePairingSession(
  input: ConsumePairingInput,
): Promise<ConsumePairingResult> {
  const now = input.now ?? new Date();
  const index = input.sessions.findIndex((session) => session.id === input.sessionId);
  if (index < 0) {
    return { ok: false, code: 'unknown_session' };
  }
  const session = input.sessions[index]!;
  if (session.consumedAt !== undefined) {
    return { ok: false, code: 'already_consumed' };
  }
  if (session.revokedAt !== undefined) {
    return { ok: false, code: 'revoked' };
  }
  if (isExpired(session, now)) {
    return { ok: false, code: 'expired' };
  }
  if (!(await verifyToken(session, input.rawToken, now))) {
    return { ok: false, code: 'invalid_token' };
  }

  const consumed: PairingRecord = { ...session, consumedAt: now.toISOString() };
  return {
    ok: true,
    sessions: input.sessions.map((candidate, position) =>
      position === index ? consumed : candidate,
    ),
    session: consumed,
  };
}
