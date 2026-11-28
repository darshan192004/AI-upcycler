import type { SecureStore } from './credentialStorage';

/**
 * Native module contract supplied by the Android Keystore bridge. The bridge is
 * injected so no native module import is needed in pure TypeScript tests.
 */
export interface AndroidKeystoreBridge {
  setItem(key: string, value: string): Promise<void>;
  getItem(key: string): Promise<string | null>;
  deleteItem(key: string): Promise<void>;
}

export function createAndroidKeystore(bridge: AndroidKeystoreBridge): SecureStore {
  return {
    read: (key: string): Promise<string | null> => bridge.getItem(key),
    write: (key: string, value: string): Promise<void> => bridge.setItem(key, value),
    remove: (key: string): Promise<void> => bridge.deleteItem(key),
  };
}
