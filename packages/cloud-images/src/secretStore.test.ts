import { describe, expect, it } from 'vitest';
import {
  createProviderSecretStore,
  hasProviderKey,
  PROVIDER_SECRET_SCOPE,
  type ProviderSecretBridge,
  type ProviderSecretScope,
} from './secretStore';

const SYNTHETIC_KEY = 'synthetic-provider-key-value';

function makeBridge(): ProviderSecretBridge & {
  values: Map<string, string>;
  calls: string[];
} {
  const values = new Map<string, string>();
  const calls: string[] = [];
  return {
    values,
    calls,
    read: async (scope: ProviderSecretScope): Promise<string | null> => {
      calls.push('read');
      return values.get(scope) ?? null;
    },
    write: async (scope: ProviderSecretScope, value: string): Promise<void> => {
      calls.push('write');
      values.set(scope, value);
    },
    delete: async (scope: ProviderSecretScope): Promise<void> => {
      calls.push('delete');
      values.delete(scope);
    },
  };
}

describe('createProviderSecretStore', () => {
  it('stores, reads, and deletes only through the injected OS keystore bridge', async () => {
    const bridge = makeBridge();
    const store = createProviderSecretStore(bridge);

    await store.set(PROVIDER_SECRET_SCOPE, SYNTHETIC_KEY);
    expect(await store.get(PROVIDER_SECRET_SCOPE)).toBe(SYNTHETIC_KEY);
    expect([...bridge.values.keys()]).toEqual([PROVIDER_SECRET_SCOPE]);
    await store.delete(PROVIDER_SECRET_SCOPE);
    expect(await store.get(PROVIDER_SECRET_SCOPE)).toBeUndefined();
    expect(bridge.calls).toEqual(['write', 'read', 'delete', 'read']);
    expect([...bridge.values.keys()]).toEqual([]);
  });

  it('reports key presence without exposing the key value', async () => {
    const bridge = makeBridge();
    const store = createProviderSecretStore(bridge);

    expect(await hasProviderKey(store)).toBe(false);
    await store.set(PROVIDER_SECRET_SCOPE, SYNTHETIC_KEY);
    expect(await hasProviderKey(store)).toBe(true);
    expect(bridge.calls).toEqual(['read', 'write', 'read']);
  });

  it('refuses an unsupported scope without touching the keystore', async () => {
    const bridge = makeBridge();
    const store = createProviderSecretStore(bridge);
    const other = 'provider:other' as ProviderSecretScope;

    await expect(store.get(other)).rejects.toMatchObject({
      code: 'invalid_provider_secret',
    });
    await expect(store.set(other, SYNTHETIC_KEY)).rejects.toMatchObject({
      code: 'invalid_provider_secret',
    });
    await expect(store.delete(other)).rejects.toMatchObject({
      code: 'invalid_provider_secret',
    });
    expect(bridge.calls).toEqual([]);
  });

  it('rejects an empty stored value with a fixed message that carries no secret', async () => {
    const bridge = makeBridge();
    bridge.values.set(PROVIDER_SECRET_SCOPE, '');
    const store = createProviderSecretStore(bridge);

    await expect(store.get(PROVIDER_SECRET_SCOPE)).rejects.toMatchObject({
      code: 'invalid_provider_secret',
      message: 'The provider key could not be read.',
    });
    await expect(store.set(PROVIDER_SECRET_SCOPE, '')).rejects.toMatchObject({
      code: 'invalid_provider_secret',
    });
  });
});
