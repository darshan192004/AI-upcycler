import { describe, expect, it } from 'vitest';
import {
  clearCredential,
  createInMemorySecretStore,
  createWindowsSecretStore,
  CREDENTIAL_KEY,
  CredentialStorageError,
  readCredential,
  storeCredential,
  type PairingCredential,
  type WindowsSecretBridge,
} from './credentialStorage';

const syntheticCode = 'synthetic-one-time-code';
const credential: PairingCredential = {
  schema: 2,
  sessionId: 'synthetic-session',
  tokenHash: 'a'.repeat(64),
  endpoint: 'http://192.168.1.42:7433',
  joinedAt: '2026-11-28T12:00:00.000Z',
};

function createBridge(): WindowsSecretBridge & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    protect: async (key: string, value: string): Promise<void> => {
      values.set(key, value);
    },
    unprotect: async (key: string): Promise<string | null> => values.get(key) ?? null,
    delete: async (key: string): Promise<void> => {
      values.delete(key);
    },
  };
}

describe('Windows credential storage', () => {
  it('stores and reads a credential without persisting the one-time code', async () => {
    const store = createInMemorySecretStore();
    await storeCredential(store, credential);
    const stored = await store.unprotect(CREDENTIAL_KEY);
    expect(stored).not.toBeNull();
    expect(stored).not.toContain(syntheticCode);
    expect(stored).not.toContain('rawToken');
    expect(await readCredential(store)).toEqual(credential);
  });

  it('returns null when no credential exists', async () => {
    expect(await readCredential(createInMemorySecretStore())).toBeNull();
  });

  it('refuses to store a credential carrying a raw code field', async () => {
    const store = createInMemorySecretStore();
    const leaked = { ...credential, rawToken: syntheticCode } as PairingCredential;
    await expect(storeCredential(store, leaked)).rejects.toThrowError(
      expect.objectContaining({ code: 'invalid_credential' }),
    );
    expect(await store.unprotect(CREDENTIAL_KEY)).toBeNull();
  });

  it('fails closed on corrupted stored data without echoing it', async () => {
    const store = createInMemorySecretStore({ [CREDENTIAL_KEY]: `broken-${syntheticCode}` });
    try {
      await readCredential(store);
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(CredentialStorageError);
      expect((error as CredentialStorageError).code).toBe('invalid_credential');
      expect((error as Error).message).not.toContain(syntheticCode);
    }
  });

  it('fails closed on a stored credential with a non-LAN endpoint', async () => {
    const store = createInMemorySecretStore({
      [CREDENTIAL_KEY]: JSON.stringify({ ...credential, endpoint: 'http://8.8.8.8:7433' }),
    });
    await expect(readCredential(store)).rejects.toThrowError(
      expect.objectContaining({ code: 'invalid_credential' }),
    );
  });

  it('clears a stored credential', async () => {
    const store = createInMemorySecretStore();
    await storeCredential(store, credential);
    await clearCredential(store);
    expect(await store.unprotect(CREDENTIAL_KEY)).toBeNull();
  });

  it('delegates protect, unprotect and delete to the injected Windows bridge', async () => {
    const bridge = createBridge();
    const store = createWindowsSecretStore(bridge);
    await storeCredential(store, credential);
    expect(bridge.values.get(CREDENTIAL_KEY)).toBe(JSON.stringify(credential));
    await clearCredential(store);
    expect(await store.unprotect(CREDENTIAL_KEY)).toBeNull();
  });
});
