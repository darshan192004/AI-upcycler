export type ProviderSecretScope = 'provider:openai';

export const PROVIDER_SECRET_SCOPE: ProviderSecretScope = 'provider:openai';

export interface SecretStore {
  get(scope: ProviderSecretScope): Promise<string | undefined>;
  set(scope: ProviderSecretScope, value: string): Promise<void>;
  delete(scope: ProviderSecretScope): Promise<void>;
}

/**
 * OS keystore surface (Android Keystore / Windows Credential Manager). The
 * native bridge is injected at the app boundary so pure TypeScript tests never
 * touch a platform secret store and the key has no file/AsyncStorage copy.
 */
export interface ProviderSecretBridge {
  read(scope: ProviderSecretScope): Promise<string | null>;
  write(scope: ProviderSecretScope, value: string): Promise<void>;
  delete(scope: ProviderSecretScope): Promise<void>;
}

const FIXED_MESSAGE = 'The provider key could not be read.';

export class ProviderSecretError extends Error {
  readonly code = 'invalid_provider_secret' as const;

  constructor() {
    super(FIXED_MESSAGE);
    this.name = 'ProviderSecretError';
  }
}

export function createProviderSecretStore(bridge: ProviderSecretBridge): SecretStore {
  const assertScope = (scope: ProviderSecretScope): void => {
    if (scope !== PROVIDER_SECRET_SCOPE) {
      throw new ProviderSecretError();
    }
  };

  return {
    get: async (scope: ProviderSecretScope): Promise<string | undefined> => {
      assertScope(scope);
      const value = await bridge.read(scope);
      if (value !== null && value.length === 0) {
        throw new ProviderSecretError();
      }
      return value ?? undefined;
    },
    set: async (scope: ProviderSecretScope, value: string): Promise<void> => {
      assertScope(scope);
      if (value.length === 0) {
        throw new ProviderSecretError();
      }
      await bridge.write(scope, value);
    },
    delete: async (scope: ProviderSecretScope): Promise<void> => {
      assertScope(scope);
      await bridge.delete(scope);
    },
  };
}

/**
 * Lets UI and API surfaces ask whether a key exists without ever receiving the
 * key value, so it cannot leak into render state or response payloads.
 */
export async function hasProviderKey(store: SecretStore): Promise<boolean> {
  const value = await store.get(PROVIDER_SECRET_SCOPE);
  return typeof value === 'string' && value.length > 0;
}
