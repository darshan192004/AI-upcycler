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

interface WebCryptoLike {
  getRandomValues?: (array: Uint8Array) => void;
  subtle?: { digest?: (algorithm: string, data: Uint8Array) => Promise<ArrayBuffer> };
}

function webCrypto(): WebCryptoLike | undefined {
  return (globalThis as { crypto?: WebCryptoLike }).crypto;
}

/**
 * Random bytes from WebCrypto when present. Hermes on Android/RN Windows has
 * no `globalThis.crypto` at all (verified on device: `Cannot read property
 * 'getRandomValues' of undefined`), so fall back to a degraded entropy mix.
 * Pairing tokens are single-use, short-lived (TTL), and only their hash is
 * stored; a native SecureRandom source is the planned hardening.
 */
export function randomBytes(count: number): Uint8Array {
  const bytes = new Uint8Array(count);
  const getRandomValues = webCrypto()?.getRandomValues;
  if (typeof getRandomValues === 'function') {
    getRandomValues.call(webCrypto(), bytes);
    return bytes;
  }
  const stamp = Date.now();
  const perf =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0;
  for (let i = 0; i < count; i += 1) {
    bytes[i] =
      (Math.floor(Math.random() * 256) ^
        ((stamp >> ((i % 4) * 8)) & 0xff) ^
        (Math.floor(perf * (i + 1)) & 0xff)) &
      0xff;
  }
  return bytes;
}

export function randomHex(byteCount: number): string {
  return Array.from(randomBytes(byteCount), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export type NativeRandomHexProvider = (byteCount: number) => Promise<string>;

let nativeRandomHexProvider: NativeRandomHexProvider | null = null;

/**
 * Optional platform entropy source (e.g. Android SecureRandom via a native
 * module), registered by the host app. Preferred for secret tokens when set;
 * the synchronous fallbacks above remain for runtimes without one.
 */
export function setNativeRandomHexProvider(provider: NativeRandomHexProvider | null): void {
  nativeRandomHexProvider = provider;
}

async function randomTokenHex(): Promise<string> {
  if (nativeRandomHexProvider !== null) {
    try {
      const hex = await nativeRandomHexProvider(16);
      if (/^[0-9a-f]{32}$/.test(hex)) {
        return hex;
      }
    } catch {
      // Fall through to the synchronous entropy sources.
    }
  }
  return randomHex(16);
}

function utf8Bytes(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const cp = text.codePointAt(i) ?? 0;
    if (cp > 0xffff) i += 1;
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return new Uint8Array(out);
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** Pure-TS SHA-256 (FIPS 180-4) for runtimes without WebCrypto (Hermes). */
function sha256Bytes(input: Uint8Array): Uint8Array {
  const bitLen = input.length * 8;
  const paddedLen = (((input.length + 9 + 63) >> 6) << 6) || 64;
  const msg = new Uint8Array(paddedLen);
  msg.set(input);
  msg[input.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);

  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Array<number>(64).fill(0);
  const rotr = (x: number, n: number): number => ((x >>> n) | (x << (32 - n))) >>> 0;

  for (let block = 0; block < paddedLen; block += 64) {
    for (let t = 0; t < 16; t += 1) {
      w[t] = view.getUint32(block + t * 4, false);
    }
    for (let t = 16; t < 64; t += 1) {
      const s0 = (rotr(w[t - 15]!, 7) ^ rotr(w[t - 15]!, 18) ^ (w[t - 15]! >>> 3)) >>> 0;
      const s1 = (rotr(w[t - 2]!, 17) ^ rotr(w[t - 2]!, 19) ^ (w[t - 2]! >>> 10)) >>> 0;
      w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as unknown as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let t = 0; t < 64; t += 1) {
      const s1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (hh + s1 + ch + SHA256_K[t]! + w[t]!) >>> 0;
      const s0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (s0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0;
    h[1] = (h[1]! + b) >>> 0;
    h[2] = (h[2]! + c) >>> 0;
    h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0;
    h[5] = (h[5]! + f) >>> 0;
    h[6] = (h[6]! + g) >>> 0;
    h[7] = (h[7]! + hh) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  h.forEach((word, i) => outView.setUint32(i * 4, word, false));
  return out;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = webCrypto()?.subtle?.digest;
  if (typeof digest === 'function') {
    try {
      const bytes =
        typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text) : utf8Bytes(text);
      const result = await digest.call(webCrypto()!.subtle, 'SHA-256', bytes);
      return toHex(new Uint8Array(result));
    } catch {
      // Fall through to the pure implementation below.
    }
  }
  return toHex(sha256Bytes(utf8Bytes(text)));
}

export async function createPairingSession(input: CreatePairingInput): Promise<CreatedPairing> {
  if (input.id.length === 0) {
    throw new Error('id must be non-empty');
  }
  if (!Number.isFinite(input.ttlMs) || input.ttlMs <= 0) {
    throw new Error('ttlMs must be positive');
  }
  const now = input.now ?? new Date();
  const rawToken = await randomTokenHex();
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
