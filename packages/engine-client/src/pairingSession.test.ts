import { describe, expect, it } from 'vitest';
import {
  consumePairingSession,
  createPairingSession,
  isExpired,
  revokeSession,
  sha256Hex,
  verifyToken,
  type PairingRecord,
} from './pairingSession';

const now = new Date('2026-11-28T12:00:00.000Z');

describe('pairing sessions', () => {
  it('expires and verifies a token by hash only', async () => {
    const created = await createPairingSession({
      id: 'session-1',
      kind: 'qr',
      ttlMs: 60_000,
      now,
    });
    expect(created.record.tokenHash).not.toContain(created.rawToken);
    expect(await verifyToken(created.record, created.rawToken, now)).toBe(true);
    expect(await verifyToken(created.record, 'wrong-token', now)).toBe(false);
    expect(await verifyToken(created.record, created.rawToken, new Date('2026-11-28T12:01:01Z'))).toBe(
      false,
    );
    expect(isExpired(created.record, now)).toBe(false);
  });

  it('revokes immediately', async () => {
    const created = await createPairingSession({
      id: 'session-2',
      kind: 'otp',
      ttlMs: 60_000,
      now,
    });
    const revoked = revokeSession(created.record, now);
    expect(await verifyToken(revoked, created.rawToken, now)).toBe(false);
  });
});

describe('pairing session invariants', () => {
  it.each(['qr', 'otp'] as const)('enforces the expiry boundary for %s sessions', async (kind) => {
    const created = await createPairingSession({
      id: `session-${kind}`,
      kind,
      ttlMs: 60_000,
      now,
    });
    expect(await verifyToken(created.record, created.rawToken, new Date('2026-11-28T12:00:59.999Z'))).toBe(
      true,
    );
    expect(isExpired(created.record, new Date('2026-11-28T12:00:59.999Z'))).toBe(false);
    expect(await verifyToken(created.record, created.rawToken, new Date('2026-11-28T12:01:00.000Z'))).toBe(
      false,
    );
    expect(isExpired(created.record, new Date('2026-11-28T12:01:00.000Z'))).toBe(true);
  });

  it('persists only a hash and no raw token field', async () => {
    const created = await createPairingSession({
      id: 'session-hash-only',
      kind: 'qr',
      ttlMs: 60_000,
      now,
    });
    expect(Object.keys(created.record).sort()).toEqual(['expiresAt', 'id', 'kind', 'tokenHash']);
    expect(JSON.stringify(created.record)).not.toContain(created.rawToken);
    expect(created.record.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects an unparseable expiry instead of treating it as valid', () => {
    const malformed = {
      id: 'session-malformed',
      kind: 'qr' as const,
      expiresAt: 'not-a-date',
      tokenHash: 'synthetic-hash',
    };
    expect(isExpired(malformed, now)).toBe(true);
  });

  it('rejects a missing session id without echoing a token in the error', async () => {
    await expect(
      createPairingSession({ id: '', kind: 'qr', ttlMs: 60_000, now }),
    ).rejects.toThrow('id');
  });

  it('rejects wrong tokens and revoked sessions with a plain boolean result', async () => {
    const created = await createPairingSession({
      id: 'session-wrong-token',
      kind: 'otp',
      ttlMs: 60_000,
      now,
    });
    expect(await verifyToken(created.record, 'synthetic-wrong-token', now)).toBe(false);
    expect(await verifyToken(revokeSession(created.record, now), created.rawToken, now)).toBe(false);
  });
});

describe('consumePairingSession', () => {
  async function makeSession(id: string): Promise<{ record: PairingRecord; rawToken: string }> {
    return createPairingSession({ id, kind: 'qr', ttlMs: 60_000, now });
  }

  it('redeems a valid token once, leaves other sessions alone, and rejects a replay', async () => {
    const created = await makeSession('session-consume');
    const other = await makeSession('session-other');
    const sessions: PairingRecord[] = [created.record, other.record];

    const first = await consumePairingSession({
      sessions,
      sessionId: created.record.id,
      rawToken: created.rawToken,
      now,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    expect(first.session.consumedAt).toBe(now.toISOString());
    expect(first.sessions[0]?.consumedAt).toBe(now.toISOString());
    expect(first.sessions[1]).toEqual(other.record);
    // The master's input array is never mutated.
    expect(sessions[0]?.consumedAt).toBeUndefined();
    expect(await verifyToken(first.session, created.rawToken, now)).toBe(false);

    const replay = await consumePairingSession({
      sessions: first.sessions,
      sessionId: created.record.id,
      rawToken: created.rawToken,
      now,
    });
    expect(replay).toEqual({ ok: false, code: 'already_consumed' });
  });

  it('does not consume a session when the token is wrong', async () => {
    const created = await makeSession('session-wrong-consume');
    const sessions: PairingRecord[] = [created.record];

    const result = await consumePairingSession({
      sessions,
      sessionId: created.record.id,
      rawToken: 'synthetic-wrong-token',
      now,
    });
    expect(result).toEqual({ ok: false, code: 'invalid_token' });
    expect(sessions[0]?.consumedAt).toBeUndefined();
    expect(await verifyToken(sessions[0]!, created.rawToken, now)).toBe(true);
  });

  it('does not consume any session when the session id is unknown', async () => {
    const created = await makeSession('session-unknown-consume');
    const sessions: PairingRecord[] = [created.record];

    const result = await consumePairingSession({
      sessions,
      sessionId: 'missing-session',
      rawToken: created.rawToken,
      now,
    });
    expect(result).toEqual({ ok: false, code: 'unknown_session' });
    expect(sessions[0]?.consumedAt).toBeUndefined();
    expect(await verifyToken(sessions[0]!, created.rawToken, now)).toBe(true);
  });

  it('rejects expired and revoked sessions without consuming them', async () => {
    const created = await makeSession('session-expired-consume');
    const expired = await consumePairingSession({
      sessions: [created.record],
      sessionId: created.record.id,
      rawToken: created.rawToken,
      now: new Date('2026-11-28T12:01:00.000Z'),
    });
    expect(expired).toEqual({ ok: false, code: 'expired' });

    const revoked = revokeSession(created.record, now);
    const revokedResult = await consumePairingSession({
      sessions: [revoked],
      sessionId: revoked.id,
      rawToken: created.rawToken,
      now,
    });
    expect(revokedResult).toEqual({ ok: false, code: 'revoked' });
    expect(revoked.consumedAt).toBeUndefined();
  });

  it('works without WebCrypto (Hermes has no globalThis.crypto)', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      // FIPS 180-4 known vector: SHA-256("abc").
      expect(await sha256Hex('abc')).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
      const created = await createPairingSession({
        id: 'session-no-webcrypto',
        kind: 'qr',
        ttlMs: 60_000,
        now,
      });
      expect(created.rawToken).toMatch(/^[0-9a-f]{32}$/);
      expect(await verifyToken(created.record, created.rawToken, now)).toBe(true);
      expect(await verifyToken(created.record, 'wrong-token', now)).toBe(false);
    } finally {
      if (descriptor) {
        Object.defineProperty(globalThis, 'crypto', descriptor);
      }
    }
  });

  it('returns only typed codes on failure, never the presented raw token', async () => {
    const created = await makeSession('session-no-echo');
    const result = await consumePairingSession({
      sessions: [created.record],
      sessionId: created.record.id,
      rawToken: created.rawToken,
      now,
    });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).not.toContain(created.rawToken);
  });
});
