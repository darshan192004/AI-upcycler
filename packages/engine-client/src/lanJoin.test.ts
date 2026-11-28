import { createServer, type Server } from 'node:http';
import { describe, expect, it } from 'vitest';
import { parseOtpPayload } from '../../../apps/desktop/src/worker/otpPayload';
import { createClusterState } from './deviceState';
import { createFetchJoinTransport, createLanJoinHandler, LanJoinTransportError } from './lanJoin';
import { createMasterJoinEndpoint } from './masterJoinEndpoint';
import { createMasterPairing, registerMasterPairingSession } from './masterPairing';

const now = new Date('2026-11-29T12:00:00.000Z');

const heartbeat = {
  deviceId: 'desktop-1',
  name: 'Laptop',
  role: 'worker' as const,
  ramBytes: 8_000_000_000,
  bandwidthMbps: 540,
  observedAt: '2026-11-29T12:00:00.000Z',
};

async function seededHandler() {
  const pairing = await createMasterPairing({
    id: 'lan-session',
    kind: 'otp',
    endpoint: 'http://192.168.1.24:1420',
    ttlMs: 60_000,
    now,
  });
  const endpoint = createMasterJoinEndpoint(
    registerMasterPairingSession(createClusterState(), pairing.record, now),
    now,
  );
  return { handler: createLanJoinHandler(endpoint), endpoint, rawToken: pairing.payload.rawToken };
}

describe('LAN join handler — master wire seam', () => {
  it('redeems a well-formed body and never echoes the token', async () => {
    const { handler, endpoint, rawToken } = await seededHandler();

    const response = await handler(
      { sessionId: 'lan-session', token: rawToken, heartbeat },
      now,
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true, deviceId: 'desktop-1' });
    expect(JSON.stringify(response.body)).not.toContain(rawToken);
    expect(endpoint.getState().devices).toHaveLength(1);
  });

  it('rejects a malformed body as 400 without mutating state', async () => {
    const { handler, endpoint } = await seededHandler();

    const response = await handler(
      { sessionId: 'lan-session', token: 'any-token', heartbeat: { ...heartbeat, role: 'master' } },
      now,
    );

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ ok: false, code: 'invalid_request' });
    expect(endpoint.getState().devices).toHaveLength(0);
  });

  it('maps a duplicate device to 409 and a replayed token to 401', async () => {
    const { handler, endpoint, rawToken } = await seededHandler();
    const first = await handler({ sessionId: 'lan-session', token: rawToken, heartbeat }, now);
    expect(first.status).toBe(200);

    const duplicate = await handler(
      { sessionId: 'lan-session', token: rawToken, heartbeat },
      now,
    );
    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toMatchObject({ ok: false, code: 'duplicate_device' });

    const replay = await handler(
      { sessionId: 'lan-session', token: rawToken, heartbeat: { ...heartbeat, deviceId: 'desktop-2' } },
      now,
    );
    expect(replay.status).toBe(401);
    expect(replay.body).toMatchObject({ ok: false, code: 'already_consumed' });
    expect(JSON.stringify(replay.body)).not.toContain(rawToken);
    expect(endpoint.getState().devices).toHaveLength(1);
    expect(endpoint.getState().devices[0]?.deviceId).toBe('desktop-1');
  });
});

async function startLoopbackServer(
  respond: (input: unknown) => Promise<{ status: number; body: unknown }>,
): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer((request, response) => {
    let raw = '';
    request.on('data', (chunk: Buffer) => {
      raw += chunk.toString();
    });
    request.on('end', () => {
      void (async (): Promise<void> => {
        let input: unknown = null;
        try {
          input = JSON.parse(raw) as unknown;
        } catch {
          input = null;
        }
        const result = await respond(input);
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

describe('LAN join transport — worker wire seam', () => {
  it('redeems a pairing code over a real HTTP POST', async () => {
    const { handler, endpoint, rawToken } = await seededHandler();
    const server = await startLoopbackServer((input) => handler(input, now));
    try {
      const transport = createFetchJoinTransport();

      await transport.join({
        endpoint: server.url,
        sessionId: 'lan-session',
        token: rawToken,
        heartbeat,
      });

      expect(endpoint.getState().devices).toHaveLength(1);
      expect(endpoint.getState().devices[0]?.deviceId).toBe('desktop-1');
    } finally {
      await server.close();
    }
  });

  it('surfaces a typed rejection without leaking the token', async () => {
    const { handler, endpoint, rawToken } = await seededHandler();
    const server = await startLoopbackServer((input) => handler(input, now));
    try {
      const transport = createFetchJoinTransport();
      await transport.join({
        endpoint: server.url,
        sessionId: 'lan-session',
        token: rawToken,
        heartbeat,
      });

      let error: unknown;
      try {
        await transport.join({
          endpoint: server.url,
          sessionId: 'lan-session',
          token: rawToken,
          heartbeat: { ...heartbeat, deviceId: 'desktop-2' },
        });
      } catch (caught) {
        error = caught;
      }

      expect(error).toBeInstanceOf(LanJoinTransportError);
      if (error instanceof LanJoinTransportError) {
        expect(error.code).toBe('rejected');
        expect(error.status).toBe(401);
        expect(error.reason).toBe('already_consumed');
        expect(`${error.message}${error.reason ?? ''}`).not.toContain(rawToken);
      }
      expect(endpoint.getState().devices).toHaveLength(1);
    } finally {
      await server.close();
    }
  });

  it('refuses an endpoint with no explicit port before fetching', async () => {
    const transport = createFetchJoinTransport(async () => {
      throw new Error('fetch must not be called');
    });

    await expect(
      transport.join({
        endpoint: 'http://192.168.1.24',
        sessionId: 'lan-session',
        token: 'synthetic-token',
        heartbeat,
      }),
    ).rejects.toMatchObject({ code: 'invalid_endpoint' });
  });

  it('carries a master OTP payload through the wire to a paired device', async () => {
    const pairing = await createMasterPairing({
      id: 'wire-session',
      kind: 'otp',
      endpoint: 'http://192.168.1.24:1420',
      ttlMs: 60_000,
      now,
    });
    const parsed = parseOtpPayload(pairing.displayValue, now);
    const endpoint = createMasterJoinEndpoint(
      registerMasterPairingSession(createClusterState(), pairing.record, now),
      now,
    );
    const server = await startLoopbackServer((input) => createLanJoinHandler(endpoint)(input, now));
    try {
      await createFetchJoinTransport().join({
        endpoint: server.url,
        sessionId: parsed.session.id,
        token: parsed.rawToken,
        heartbeat,
      });

      expect(endpoint.getState().devices).toMatchObject([
        { deviceId: 'desktop-1', sessionId: 'wire-session' },
      ]);
      expect(endpoint.getState().sessions[0]?.consumedAt).toBe(now.toISOString());
    } finally {
      await server.close();
    }
  });
});
