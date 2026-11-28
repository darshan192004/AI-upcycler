import { describe, expect, it } from 'vitest';
import { createAndroidKeystore, type AndroidKeystoreBridge } from './androidKeystore';
import { CREDENTIAL_KEY, storeCredential, type PairingCredential } from './credentialStorage';

function createBridge(): AndroidKeystoreBridge & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    setItem: async (key: string, value: string): Promise<void> => {
      values.set(key, value);
    },
    getItem: async (key: string): Promise<string | null> => values.get(key) ?? null,
    deleteItem: async (key: string): Promise<void> => {
      values.delete(key);
    },
  };
}

const credential: PairingCredential = {
  schema: 1,
  sessionId: 'synthetic-session',
  tokenHash: 'a'.repeat(64),
  endpoint: 'http://192.168.1.42:7433',
  joinedAt: '2026-11-28T12:00:00.000Z',
};

describe('createAndroidKeystore', () => {
  it('delegates reads, writes and deletes to the injected native bridge', async () => {
    const bridge = createBridge();
    const store = createAndroidKeystore(bridge);
    await store.write(CREDENTIAL_KEY, 'synthetic-value');
    expect(await store.read(CREDENTIAL_KEY)).toBe('synthetic-value');
    await store.remove(CREDENTIAL_KEY);
    expect(await store.read(CREDENTIAL_KEY)).toBeNull();
  });

  it('writes a pairing credential through the Keystore bridge without a raw token', async () => {
    const bridge = createBridge();
    await storeCredential(createAndroidKeystore(bridge), credential);
    expect(bridge.values.get(CREDENTIAL_KEY)).toBe(JSON.stringify(credential));
    expect(bridge.values.get(CREDENTIAL_KEY)).not.toContain('rawToken');
  });
});
