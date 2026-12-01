import { parseLanEndpoint } from './qrPayload';

export const CREDENTIAL_KEY = 'ai-upcycler.pairing.credential.v1';

export interface PairingCredential {
  schema: 1;
  sessionId: string;
  tokenHash: string;
  endpoint: string;
  joinedAt: string;
}

/** Minimal native secure-store surface; Android Keystore is injected at the app boundary. */
export interface SecureStore {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export class CredentialStorageError extends Error {
  readonly code = 'invalid_credential' as const;

  constructor() {
    super('Stored pairing credential is invalid.');
    this.name = 'CredentialStorageError';
  }
}

export function createInMemorySecureStore(seed: Record<string, string> = {}): SecureStore {
  const entries = new Map<string, string>(Object.entries(seed));
  return {
    read: async (key: string): Promise<string | null> => entries.get(key) ?? null,
    write: async (key: string, value: string): Promise<void> => {
      entries.set(key, value);
    },
    remove: async (key: string): Promise<void> => {
      entries.delete(key);
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateCredential(value: unknown): PairingCredential {
  if (!isRecord(value) || Object.keys(value).length !== 5 || value.schema !== 1) {
    throw new CredentialStorageError();
  }
  if (typeof value.sessionId !== 'string' || value.sessionId.length === 0) {
    throw new CredentialStorageError();
  }
  if (typeof value.tokenHash !== 'string' || !/^[0-9a-f]{64}$/.test(value.tokenHash)) {
    throw new CredentialStorageError();
  }
  if (typeof value.endpoint !== 'string') {
    throw new CredentialStorageError();
  }
  let endpoint: string;
  try {
    endpoint = parseLanEndpoint(value.endpoint);
  } catch {
    throw new CredentialStorageError();
  }
  if (endpoint !== value.endpoint) {
    throw new CredentialStorageError();
  }
  if (typeof value.joinedAt !== 'string' || !Number.isFinite(Date.parse(value.joinedAt))) {
    throw new CredentialStorageError();
  }
  return {
    schema: 1,
    sessionId: value.sessionId,
    tokenHash: value.tokenHash,
    endpoint,
    joinedAt: value.joinedAt,
  };
}

export async function storeCredential(
  store: SecureStore,
  credential: PairingCredential,
): Promise<void> {
  const validated = validateCredential(credential);
  await store.write(CREDENTIAL_KEY, JSON.stringify(validated));
}

export async function readCredential(store: SecureStore): Promise<PairingCredential | null> {
  const raw = await store.read(CREDENTIAL_KEY);
  if (raw === null) {
    return null;
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw) as unknown;
  } catch {
    throw new CredentialStorageError();
  }
  return validateCredential(decoded);
}

export async function clearCredential(store: SecureStore): Promise<void> {
  await store.remove(CREDENTIAL_KEY);
}
