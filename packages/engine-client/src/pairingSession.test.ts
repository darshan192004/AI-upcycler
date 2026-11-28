import { describe, expect, it } from 'vitest';
import { createPairingSession, isExpired, revokeSession, verifyToken } from './pairingSession';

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
