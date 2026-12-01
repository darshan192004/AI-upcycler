import { parsePairingSession, type PairingSession } from '../protocol';

export const QR_PAYLOAD_SCHEMA = 1 as const;

export interface ScannedQrPayload {
  schema: typeof QR_PAYLOAD_SCHEMA;
  endpoint: string;
  session: PairingSession;
  rawToken: string;
}

export type QrValidationErrorCode =
  | 'malformed_payload'
  | 'unsupported_schema'
  | 'wrong_session_kind'
  | 'expired_session'
  | 'non_lan_endpoint'
  | 'missing_token';

const MESSAGES: Record<QrValidationErrorCode, string> = {
  malformed_payload: 'This QR code is not a valid cluster pairing code.',
  unsupported_schema: 'This QR code uses an unsupported pairing format. Ask the master for a new code.',
  wrong_session_kind: 'This QR code is not a mobile worker code. Use the desktop OTP flow instead.',
  expired_session: 'This pairing code has expired. Ask the master for a new code.',
  non_lan_endpoint: 'This pairing code does not point to a device on your local network.',
  missing_token: 'This pairing code is incomplete. Ask the master for a new code.',
};

export class QrValidationError extends Error {
  readonly code: QrValidationErrorCode;

  constructor(code: QrValidationErrorCode) {
    super(MESSAGES[code]);
    this.name = 'QrValidationError';
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

export function parseLanEndpoint(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new QrValidationError('non_lan_endpoint');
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
    throw new QrValidationError('non_lan_endpoint');
  }
  const port = Number(url.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new QrValidationError('non_lan_endpoint');
  }
  const host = url.hostname.replace(/^\[/, '').replace(/\]$/, '');
  if (!isPrivateIpv4(host) && !isUniqueLocalIpv6(host)) {
    throw new QrValidationError('non_lan_endpoint');
  }
  return `${url.protocol}//${url.host}`;
}

export function parseScannedQr(raw: string, now: Date = new Date()): ScannedQrPayload {
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw) as unknown;
  } catch {
    throw new QrValidationError('malformed_payload');
  }
  if (!isRecord(decoded)) {
    throw new QrValidationError('malformed_payload');
  }
  if (decoded.schema !== QR_PAYLOAD_SCHEMA) {
    throw new QrValidationError('unsupported_schema');
  }

  let session: PairingSession;
  try {
    session = parsePairingSession(decoded.session);
  } catch {
    throw new QrValidationError('malformed_payload');
  }
  if (session.kind !== 'qr') {
    throw new QrValidationError('wrong_session_kind');
  }
  const expiresAt = Date.parse(session.expiresAt);
  if (!Number.isFinite(expiresAt) || now.getTime() >= expiresAt) {
    throw new QrValidationError('expired_session');
  }

  const endpoint = parseLanEndpoint(typeof decoded.endpoint === 'string' ? decoded.endpoint : '');
  if (typeof decoded.rawToken !== 'string' || decoded.rawToken.length === 0) {
    throw new QrValidationError('missing_token');
  }

  return {
    schema: QR_PAYLOAD_SCHEMA,
    endpoint,
    session,
    rawToken: decoded.rawToken,
  };
}
