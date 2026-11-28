import { describe, expect, it } from 'vitest';
import {
  clearCredential,
  createInMemorySecureStore,
  CREDENTIAL_KEY,
  CredentialStorageError,
  readCredential,
  storeCredential,
  type PairingCredential,
} from './credentialStorage';

const syntheticToken = 'synthetic-one-time-token';
const credential: PairingCredential = {
  schema: 1,
  sessionId: 'synthetic-session',
  tokenHash: 'a'.repeat(64),
  endpoint: 'http://192.168.1.42:7433',
  joinedAt: '2026-11-28T12:00:00.000Z',
};

describe('credential storage', () => {
  it('stores and reads a credential without persisting a raw token', async () => {
    const store = createInMemorySecureStore();
    await storeCredential(store, credential);
    const stored = await store.read(CREDENTIAL_KEY);
    expect(stored).not.toBeNull();
    expect(stored).not.toContain(syntheticToken);
    expect(stored).not.toContain('rawToken');
    expect(await readCredential(store)).toEqual(credential);
  });

  it('returns null when no credential exists', async () => {
    expect(await readCredential(createInMemorySecureStore())).toBeNull();
  });

  it('refuses to store a credential carrying a raw token field', async () => {
    const store = createInMemorySecureStore();
    const leaked = { ...credential, rawToken: syntheticToken } as PairingCredential;
    await expect(storeCredential(store, leaked)).rejects.toThrowError(
      expect.objectContaining({ code: 'invalid_credential' }),
    );
    expect(await store.read(CREDENTIAL_KEY)).toBeNull();
  });

  it('fails closed on corrupted stored data without echoing its contents', async () => {
    const store = createInMemorySecureStore({ [CREDENTIAL_KEY]: `broken-${syntheticToken}` });
    try {
      await readCredential(store);
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(CredentialStorageError);
      expect((error as CredentialStorageError).code).toBe('invalid_credential');
      expect((error as Error).message).not.toContain(syntheticToken);
    }
  });

  it('fails closed on a stored credential with a non-LAN endpoint', async () => {
    const store = createInMemorySecureStore({
      [CREDENTIAL_KEY]: JSON.stringify({ ...credential, endpoint: 'http://8.8.8.8:7433' }),
    });
    await expect(readCredential(store)).rejects.toThrowError(
      expect.objectContaining({ code: 'invalid_credential' }),
    );
  });

  it('clears a stored credential', async () => {
    const store = createInMemorySecureStore();
    await storeCredential(store, credential);
    await clearCredential(store);
    expect(await store.read(CREDENTIAL_KEY)).toBeNull();
  });
});
