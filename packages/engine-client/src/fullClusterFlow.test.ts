import { createServer, type Server } from 'node:http';
import { describe, expect, it } from 'vitest';
import {
  CREDENTIAL_KEY as DESKTOP_CREDENTIAL_KEY,
  createInMemorySecretStore,
  readCredential as readDesktopCredential,
} from '../../../apps/desktop/src/worker/credentialStorage';
import { joinWorkerCluster as joinDesktopWorkerCluster } from '../../../apps/desktop/src/worker/WorkerJoin';
import {
  CREDENTIAL_KEY as MOBILE_CREDENTIAL_KEY,
  createInMemorySecureStore,
} from '../../../apps/mobile/src/worker/credentialStorage';
import { joinWorkerCluster as joinMobileWorkerCluster } from '../../../apps/mobile/src/worker/WorkerJoin';
import { createClusterState, listDevices, switchDeviceRole, unpairDevice } from './deviceState';
import {
  createFetchJoinTransport,
  createLanJoinHandler,
  type LanJoinHandler,
  type LanJoinTransport,
} from './lanJoin';
import { createMasterJoinEndpoint } from './masterJoinEndpoint';
import { createMasterPairing, registerMasterPairingSession } from './masterPairing';

/**
 * Device-free integration of both role directions through the real seams.
 * This is code-level wiring evidence only: a loopback socket is not a two-device
 * LAN run, and the in-memory stores are not OS keystores.
 */

const now = new Date('2026-11-29T12:00:00.000Z');
const MASTER_ENDPOINT = 'http://192.168.1.24:1420';

type PairingKind = 'qr' | 'otp';

async function startMaster(kind: PairingKind, sessionId: string): Promise<{
  pairing: Awaited<ReturnType<typeof createMasterPairing>>;
  endpoint: ReturnType<typeof createMasterJoinEndpoint>;
  handler: LanJoinHandler;
}> {
  const pairing = await createMasterPairing({
    id: sessionId,
    kind,
    endpoint: MASTER_ENDPOINT,
    ttlMs: 60_000,
    now,
  });
  const endpoint = createMasterJoinEndpoint(
    registerMasterPairingSession(createClusterState(), pairing.record, now),
    now,
  );
  return { pairing, endpoint, handler: createLanJoinHandler(endpoint) };
}

async function startLoopbackServer(
  handler: LanJoinHandler,
): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer((request, response) => {
    let raw = '';
    request.on('data', (chunk: Buffer) => {
      raw += chunk.toString();
    });
    request.on('end', () => {
      void (async () => {
        let input: unknown = null;
        try {
          input = JSON.parse(raw) as unknown;
        } catch {
          input = null;
        }
        const result = await handler(input, now);
        response.writeHead(result.status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(result.body));
      })();
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('loopback server has no port');
  }
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

/**
 * The worker parsers intentionally reject loopback addresses as non-LAN, so
 * the pairing payload stays a realistic private-IP endpoint. This test-only
 * transport preserves the real joinUrl validation and body but redirects the
 * POST to the loopback server; it never contacts the LAN address.
 */
function loopbackJoinTransport(serverUrl: string): LanJoinTransport {
  const realFetch = globalThis.fetch;
  return createFetchJoinTransport((input, init) => {
    const requested =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const path = new URL(requested).pathname;
    return realFetch(`${serverUrl}${path}`, init);
  });
}

describe('full cluster flow — both role directions', () => {
  it('joins an Android worker by master QR, then reverses roles in cluster state', async () => {
    const { pairing, endpoint, handler } = await startMaster('qr', 'flow-qr-session');
    const server = await startLoopbackServer(handler);
    try {
      const store = createInMemorySecureStore();
      const credential = await joinMobileWorkerCluster({
        qrText: pairing.displayValue,
        device: {
          deviceId: 'phone-1',
          name: 'Phone',
          ramBytes: 4_000_000_000,
          bandwidthMbps: 300,
        },
        transport: loopbackJoinTransport(server.url),
        secureStore: store,
        now,
      });

      expect(credential).toMatchObject({ schema: 1, sessionId: 'flow-qr-session' });
      expect(endpoint.getState().devices).toMatchObject([
        { deviceId: 'phone-1', sessionId: 'flow-qr-session', role: 'worker' },
      ]);
      expect(endpoint.getState().sessions[0]?.consumedAt).toBe(now.toISOString());

      const stored = await store.read(MOBILE_CREDENTIAL_KEY);
      expect(stored).not.toContain(pairing.payload.rawToken);
      expect(JSON.stringify(endpoint.getState())).not.toContain(pairing.payload.rawToken);

      const reversed = switchDeviceRole(endpoint.getState(), 'phone-1', 'master', now);
      expect(reversed).toMatchObject({
        ok: true,
        transition: { unload: ['worker'], restart: ['master'] },
      });
      if (!reversed.ok) {
        throw new Error(reversed.message);
      }
      expect(listDevices(reversed.state)).toMatchObject([
        { deviceId: 'phone-1', role: 'master' },
      ]);
    } finally {
      await server.close();
    }
  });

  it('joins a Windows worker by master OTP, then unpair revokes its session', async () => {
    const { pairing, endpoint, handler } = await startMaster('otp', 'flow-otp-session');
    const server = await startLoopbackServer(handler);
    try {
      const store = createInMemorySecretStore();
      const outcome = await joinDesktopWorkerCluster({
        otpText: pairing.displayValue,
        device: {
          deviceId: 'desktop-1',
          name: 'Laptop',
          ramBytes: 8_000_000_000,
          bandwidthMbps: 540,
        },
        transport: loopbackJoinTransport(server.url),
        secureStore: store,
        now,
      });

      expect(outcome.ok).toBe(true);
      if (!outcome.ok) {
        throw new Error(outcome.message);
      }
      expect(outcome.credential).toMatchObject({ schema: 2, sessionId: 'flow-otp-session' });
      expect(endpoint.getState().devices).toMatchObject([
        { deviceId: 'desktop-1', sessionId: 'flow-otp-session', role: 'worker' },
      ]);

      const stored = await readDesktopCredential(store);
      expect(stored?.tokenHash).toBe(pairing.payload.session.tokenHash);
      expect(JSON.stringify(stored)).not.toContain(pairing.payload.rawToken);
      expect(await store.unprotect(DESKTOP_CREDENTIAL_KEY)).not.toContain(
        pairing.payload.rawToken,
      );

      const removed = unpairDevice(endpoint.getState(), 'desktop-1', now);
      expect(removed).toMatchObject({
        ok: true,
        revokedSessionId: 'flow-otp-session',
        removal: { type: 'device_removed', deviceId: 'desktop-1' },
      });
      if (!removed.ok) {
        throw new Error(removed.message);
      }
      expect(removed.state.devices).toHaveLength(0);
      expect(removed.state.sessions[0]?.revokedAt).toBe(now.toISOString());
    } finally {
      await server.close();
    }
  });
});
