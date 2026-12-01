import { describe, expect, it } from 'vitest';
import { parseLanEndpoint, parseOtpPayload, OtpValidationError } from './otpPayload';

const now = new Date('2026-11-28T12:00:00.000Z');
const syntheticHash = 'a'.repeat(64);
const syntheticCode = 'synthetic-one-time-code';

function makeOtp(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schema: 2,
    endpoint: 'http://192.168.1.42:7433',
    session: {
      id: 'synthetic-session',
      kind: 'otp',
      expiresAt: '2026-11-28T12:01:00.000Z',
      tokenHash: syntheticHash,
    },
    rawToken: syntheticCode,
    ...overrides,
  });
}

describe('parseOtpPayload', () => {
  it('parses a valid OTP payload from a LAN master', () => {
    const payload = parseOtpPayload(makeOtp(), now);
    expect(payload.schema).toBe(2);
    expect(payload.endpoint).toBe('http://192.168.1.42:7433');
    expect(payload.session.kind).toBe('otp');
    expect(payload.session.id).toBe('synthetic-session');
    expect(payload.rawToken).toBe(syntheticCode);
  });

  it('rejects malformed JSON without echoing the code', () => {
    try {
      parseOtpPayload(`bad-${syntheticCode}`, now);
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(OtpValidationError);
      expect((error as OtpValidationError).code).toBe('malformed_payload');
      expect((error as Error).message).not.toContain(syntheticCode);
    }
  });

  it('rejects an unsupported schema', () => {
    expect(() => parseOtpPayload(makeOtp({ schema: 1 }), now)).toThrowError(
      expect.objectContaining({ code: 'unsupported_schema' }),
    );
  });

  it('rejects a QR session presented as an OTP', () => {
    const payload = makeOtp({
      session: { id: 's', kind: 'qr', expiresAt: '2026-11-28T12:01:00Z', tokenHash: syntheticHash },
    });
    expect(() => parseOtpPayload(payload, now)).toThrowError(
      expect.objectContaining({ code: 'wrong_session_kind' }),
    );
  });

  it('rejects an expired or malformed session', () => {
    const expired = makeOtp({
      session: { id: 's', kind: 'otp', expiresAt: '2026-11-28T11:00:00Z', tokenHash: syntheticHash },
    });
    expect(() => parseOtpPayload(expired, now)).toThrowError(
      expect.objectContaining({ code: 'expired_session' }),
    );
    const malformed = makeOtp({
      session: { id: 's', kind: 'otp', expiresAt: 'not-a-date', tokenHash: syntheticHash },
    });
    expect(() => parseOtpPayload(malformed, now)).toThrowError(
      expect.objectContaining({ code: 'malformed_payload' }),
    );
  });

  it('rejects a missing one-time code without echoing it', () => {
    expect(() => parseOtpPayload(makeOtp({ rawToken: '' }), now)).toThrowError(
      expect.objectContaining({ code: 'missing_code' }),
    );
  });
});

describe('parseLanEndpoint (desktop)', () => {
  it.each(['10.1.2.3', '172.20.0.4', '192.168.0.9'])(
    'accepts private IPv4 host %s with a port',
    (host) => {
      expect(parseLanEndpoint(`http://${host}:7433`)).toBe(`http://${host}:7433`);
    },
  );

  it('accepts an IPv6 unique-local host', () => {
    expect(parseLanEndpoint('http://[fd00::2]:7433')).toBe('http://[fd00::2]:7433');
  });

  it.each([
    'http://8.8.8.8:7433',
    'http://127.0.0.1:7433',
    'http://169.254.2.3:7433',
    'http://master.local:7433',
    'http://localhost:7433',
    'http://user:pass@192.168.0.9:7433',
    'http://192.168.0.9',
    'http://192.168.0.9:7433/join',
    'http://192.168.0.9:7433?code=synthetic',
    'ws://192.168.0.9:7433',
    'not a url',
  ])('rejects non-LAN or unsafe endpoint %s', (endpoint) => {
    expect(() => parseLanEndpoint(endpoint)).toThrowError(
      expect.objectContaining({ code: 'non_lan_endpoint' }),
    );
  });
});
