import { describe, expect, it } from 'vitest';
import { parseLanEndpoint, parseScannedQr, QrValidationError } from './qrPayload';

const now = new Date('2026-11-28T12:00:00.000Z');
const syntheticHash = 'a'.repeat(64);
const syntheticToken = 'synthetic-one-time-token';

function makeQr(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schema: 1,
    endpoint: 'http://192.168.1.42:7433',
    session: {
      id: 'synthetic-session',
      kind: 'qr',
      expiresAt: '2026-11-28T12:01:00.000Z',
      tokenHash: syntheticHash,
    },
    rawToken: syntheticToken,
    ...overrides,
  });
}

describe('parseScannedQr', () => {
  it('parses a valid LAN QR payload', () => {
    const payload = parseScannedQr(makeQr(), now);
    expect(payload.schema).toBe(1);
    expect(payload.endpoint).toBe('http://192.168.1.42:7433');
    expect(payload.session.kind).toBe('qr');
    expect(payload.session.id).toBe('synthetic-session');
    expect(payload.rawToken).toBe(syntheticToken);
  });

  it('rejects malformed JSON without echoing the scanned text or token', () => {
    const raw = `not-json-${syntheticToken}`;
    try {
      parseScannedQr(raw, now);
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(QrValidationError);
      expect((error as QrValidationError).code).toBe('malformed_payload');
      expect((error as Error).message).not.toContain(syntheticToken);
    }
  });

  it('rejects an unsupported schema version', () => {
    expect(() => parseScannedQr(makeQr({ schema: 2 }), now)).toThrowError(
      expect.objectContaining({ code: 'unsupported_schema' }),
    );
  });

  it('rejects an otp session presented as a QR', () => {
    const qr = makeQr({ session: { id: 's', kind: 'otp', expiresAt: '2026-11-28T12:01:00Z', tokenHash: syntheticHash } });
    expect(() => parseScannedQr(qr, now)).toThrowError(
      expect.objectContaining({ code: 'wrong_session_kind' }),
    );
  });

  it('rejects an expired session with a clear error code', () => {
    const qr = makeQr({
      session: { id: 's', kind: 'qr', expiresAt: '2026-11-28T11:59:00.000Z', tokenHash: syntheticHash },
    });
    expect(() => parseScannedQr(qr, now)).toThrowError(
      expect.objectContaining({ code: 'expired_session' }),
    );
  });

  it('rejects a session with an unparseable expiry', () => {
    const qr = makeQr({
      session: { id: 's', kind: 'qr', expiresAt: 'not-a-date', tokenHash: syntheticHash },
    });
    expect(() => parseScannedQr(qr, now)).toThrowError(
      expect.objectContaining({ code: 'malformed_payload' }),
    );
  });

  it('rejects a missing raw token without echoing a token in the error', () => {
    const qr = makeQr({ rawToken: '' });
    expect(() => parseScannedQr(qr, now)).toThrowError(
      expect.objectContaining({ code: 'missing_token' }),
    );
  });
});

describe('parseLanEndpoint', () => {
  it.each(['10.0.0.5', '172.16.4.9', '172.31.255.254', '192.168.1.42'])(
    'accepts private IPv4 host %s with an explicit port',
    (host) => {
      expect(parseLanEndpoint(`http://${host}:7433`)).toBe(`http://${host}:7433`);
    },
  );

  it('accepts an IPv6 unique-local host', () => {
    expect(parseLanEndpoint('http://[fd00::1]:7433')).toBe('http://[fd00::1]:7433');
  });

  it('accepts https on a private IPv4 host', () => {
    expect(parseLanEndpoint('https://192.168.1.42:7433')).toBe('https://192.168.1.42:7433');
  });

  it.each([
    'http://8.8.8.8:7433',
    'http://127.0.0.1:7433',
    'http://169.254.1.1:7433',
    'http://master.local:7433',
    'http://localhost:7433',
    'http://user:pass@192.168.1.42:7433',
    'http://192.168.1.42',
    'http://192.168.1.42:70000',
    'http://192.168.1.42:7433/join',
    'http://192.168.1.42:7433?token=synthetic',
    'http://[::ffff:192.168.1.42]:7433',
    'not a url',
  ])('rejects non-LAN or unsafe endpoint %s', (endpoint) => {
    expect(() => parseLanEndpoint(endpoint)).toThrowError(
      expect.objectContaining({ code: 'non_lan_endpoint' }),
    );
  });
});
