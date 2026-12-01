import { parseLanEndpoint } from './otpPayload';

export const CREDENTIAL_KEY = 'ai-upcycler.pairing.credential.v2';

export interface PairingCredential {
  schema: 2;
  sessionId: string;
  tokenHash: string;
  endpoint: string;
  joinedAt: string;
}

/**
 * Windows OS secret storage surface (DPAPI / Credential Manager). The native
 * bridge is injected at the app boundary so pure TS tests need no OS calls.
 */
export interface WindowsSecretStore {
  unprotect(key: string): Promise<string | null>;
  protect(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface WindowsSecretBridge {
  protect(key: string, value: string): Promise<void>;
  unprotect(key: string): Promise<string | null>;
  delete(key: string): Promise<void>;
}

export class CredentialStorageError extends Error {
  readonly code = 'invalid_credential' as const;

  constructor() {
    super('Stored pairing credential is invalid.');
    this.name = 'CredentialStorageError';
  }
}

export function createInMemorySecretStore(
  seed: Record<string, string> = {},
): WindowsSecretStore {
  const entries = new Map<string, string>(Object.entries(seed));
  return {
    unprotect: async (key: string): Promise<string | null> => entries.get(key) ?? null,
    protect: async (key: string, value: string): Promise<void> => {
      entries.set(key, value);
    },
    delete: async (key: string): Promise<void> => {
      entries.delete(key);
    },
  };
}

export function createWindowsSecretStore(bridge: WindowsSecretBridge): WindowsSecretStore {
  return {
    unprotect: (key: string): Promise<string | null> => bridge.unprotect(key),
    protect: (key: string, value: string): Promise<void> => bridge.protect(key, value),
    delete: (key: string): Promise<void> => bridge.delete(key),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateCredential(value: unknown): PairingCredential {
  if (!isRecord(value) || Object.keys(value).length !== 5 || value.schema !== 2) {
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
    schema: 2,
    sessionId: value.sessionId,
    tokenHash: value.tokenHash,
    endpoint,
    joinedAt: value.joinedAt,
  };
}

export async function storeCredential(
  store: WindowsSecretStore,
  credential: PairingCredential,
): Promise<void> {
  const validated = validateCredential(credential);
  await store.protect(CREDENTIAL_KEY, JSON.stringify(validated));
}

export async function readCredential(
  store: WindowsSecretStore,
): Promise<PairingCredential | null> {
  const raw = await store.unprotect(CREDENTIAL_KEY);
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

export async function clearCredential(store: WindowsSecretStore): Promise<void> {
  await store.delete(CREDENTIAL_KEY);
}
