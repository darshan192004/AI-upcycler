import { describe, expect, it } from 'vitest';
import { parseScannedQr } from '../../../apps/mobile/src/worker/qrPayload';
import { parseOtpPayload } from '../../../apps/desktop/src/worker/otpPayload';
import {
  createMasterPairing,
  createPairingId,
  MasterPairingError,
  normalizeMasterEndpoint,
  registerMasterPairingSession,
} from './masterPairing';
import { createClusterState } from './deviceState';
import { verifyToken, type PairingRecord } from './pairingSession';

const now = new Date('2026-11-29T10:00:00.000Z');

describe('master pairing generation', () => {
  it('creates a QR payload the mobile worker accepts', async () => {
    const result = await createMasterPairing({
      id: 'master-qr-1',
      kind: 'qr',
      endpoint: 'http://192.168.1.24:1420/',
      ttlMs: 120_000,
      now,
    });

    expect(result.record).toEqual({
      id: 'master-qr-1',
      kind: 'qr',
      expiresAt: '2026-11-29T10:02:00.000Z',
      tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(result.payload.schema).toBe(1);
    expect(result.payload.endpoint).toBe('http://192.168.1.24:1420');
    expect(JSON.parse(result.displayValue)).toEqual(result.payload);
    expect(JSON.stringify(result.record)).not.toContain(result.payload.rawToken);

    const scanned = parseScannedQr(result.displayValue, now);
    expect(scanned.session).toEqual(result.record);
    expect(await verifyToken(result.record, scanned.rawToken, now)).toBe(true);
  });

  it('creates an OTP payload the desktop worker accepts', async () => {
    const result = await createMasterPairing({
      id: 'master-otp-1',
      kind: 'otp',
      endpoint: 'https://[fd00::12]:1420',
      ttlMs: 90_000,
      now,
    });

    expect(result.payload.schema).toBe(2);
    expect(result.payload.endpoint).toBe('https://[fd00::12]:1420');
    const parsed = parseOtpPayload(result.displayValue, now);
    expect(parsed.session).toEqual(result.record);
    expect(await verifyToken(result.record, parsed.rawToken, now)).toBe(true);
  });

  it('normalizes only LAN endpoints with an explicit port', () => {
    expect(normalizeMasterEndpoint('http://10.0.0.8:9000/')).toBe('http://10.0.0.8:9000');
    expect(normalizeMasterEndpoint('https://172.16.4.9:8443/')).toBe(
      'https://172.16.4.9:8443',
    );
    expect(normalizeMasterEndpoint('http://[fc00::5]:1420')).toBe('http://[fc00::5]:1420');
  });

  it.each([
    'http://example.com:1420',
    'http://8.8.8.8:1420',
    'http://127.0.0.1:1420',
    'http://192.168.1.24',
    'http://user:pass@192.168.1.24:1420',
    'http://192.168.1.24:1420/path',
    'http://192.168.1.24:1420?token=1',
    'ftp://192.168.1.24:1420',
    'not a url',
  ])('rejects non-LAN endpoint %s', (endpoint) => {
    expect(() => normalizeMasterEndpoint(endpoint)).toThrow(MasterPairingError);
    expect(() => normalizeMasterEndpoint(endpoint)).toThrow(
      expect.objectContaining({ code: 'non_lan_endpoint' }),
    );
  });

  it('rejects invalid session id and ttl before creating a token', async () => {
    await expect(
      createMasterPairing({ id: '', kind: 'qr', endpoint: 'http://10.0.0.8:9000', ttlMs: 1000, now }),
    ).rejects.toThrow(expect.objectContaining({ code: 'invalid_id' }));
    await expect(
      createMasterPairing({
        id: 'bad-ttl',
        kind: 'otp',
        endpoint: 'http://10.0.0.8:9000',
        ttlMs: 0,
        now,
      }),
    ).rejects.toThrow(expect.objectContaining({ code: 'invalid_ttl' }));
  });

  it('generates opaque unique session ids', () => {
    const first = createPairingId('qr');
    const second = createPairingId('otp');
    expect(first).toMatch(/^qr-[0-9a-f]{12}$/);
    expect(second).toMatch(/^otp-[0-9a-f]{12}$/);
    expect(first).not.toBe(second);
  });

  it('registers a new session and revokes an unconsumed code of the same kind', async () => {
    const first = await createMasterPairing({
      id: 'old-qr',
      kind: 'qr',
      endpoint: 'http://10.0.0.8:9000',
      ttlMs: 60_000,
      now,
    });
    const second = await createMasterPairing({
      id: 'new-qr',
      kind: 'qr',
      endpoint: 'http://10.0.0.8:9000',
      ttlMs: 60_000,
      now,
    });
    const otp = await createMasterPairing({
      id: 'live-otp',
      kind: 'otp',
      endpoint: 'http://10.0.0.8:9000',
      ttlMs: 60_000,
      now,
    });
    const original = createClusterState();
    const withFirst = registerMasterPairingSession(original, first.record, now);
    const withOtp = registerMasterPairingSession(withFirst, otp.record, now);
    const withSecond = registerMasterPairingSession(withOtp, second.record, now);

    expect(original.sessions).toHaveLength(0);
    expect(withSecond.sessions).toHaveLength(3);
    expect(withSecond.sessions.find((session) => session.id === 'old-qr')?.revokedAt).toBe(
      now.toISOString(),
    );
    expect(withSecond.sessions.find((session) => session.id === 'live-otp')?.revokedAt).toBeUndefined();
    expect(withSecond.sessions.find((session) => session.id === 'new-qr')).toEqual(second.record);
  });

  it('leaves consumed and already revoked sessions untouched', () => {
    const consumed: PairingRecord = {
      id: 'consumed-qr',
      kind: 'qr',
      expiresAt: '2026-11-29T10:01:00.000Z',
      tokenHash: 'a'.repeat(64),
      consumedAt: now.toISOString(),
    };
    const revoked: PairingRecord = {
      id: 'revoked-qr',
      kind: 'qr',
      expiresAt: '2026-11-29T10:01:00.000Z',
      tokenHash: 'b'.repeat(64),
      revokedAt: now.toISOString(),
    };
    const state = { ...createClusterState(), sessions: [consumed, revoked] };
    const next: PairingRecord = {
      id: 'fresh-qr',
      kind: 'qr',
      expiresAt: '2026-11-29T10:02:00.000Z',
      tokenHash: 'c'.repeat(64),
    };
    const result = registerMasterPairingSession(state, next, now);
    expect(result.sessions).toEqual([consumed, revoked, next]);
  });

  it('does not leak the raw token into errors or persisted fields', async () => {
    const result = await createMasterPairing({
      id: 'master-qr-2',
      kind: 'qr',
      endpoint: 'http://192.168.1.24:1420',
      ttlMs: 60_000,
      now,
    });
    expect(Object.keys(result.payload.session).sort()).toEqual([
      'expiresAt',
      'id',
      'kind',
      'tokenHash',
    ]);
    expect(Object.keys(result.record).sort()).toEqual([
      'expiresAt',
      'id',
      'kind',
      'tokenHash',
    ]);
  });
});
