/**
 * @format
 */

import { NativeModules } from 'react-native';
import { LanListenerError, startLanListener } from '@ai-upcycler/ui';

interface LanJoinRequest {
  requestId: string;
  body: string;
}

let pendingNext: {
  resolve: (request: LanJoinRequest | null) => void;
  reject: (error: unknown) => void;
} | null = null;

const native = {
  start: jest.fn(),
  stop: jest.fn(),
  respond: jest.fn(),
  next: jest.fn(),
};

async function flush(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

function deliver(request: LanJoinRequest): void {
  const pending = pendingNext;
  pendingNext = null;
  pending?.resolve(request);
}

beforeEach(() => {
  jest.clearAllMocks();
  pendingNext = null;
  native.start.mockResolvedValue({ address: '192.168.1.10', port: 1420 });
  native.stop.mockImplementation(() => {
    const pending = pendingNext;
    pendingNext = null;
    pending?.reject(new Error('stopped'));
    return Promise.resolve();
  });
  native.respond.mockResolvedValue(undefined);
  native.next.mockImplementation(
    () =>
      new Promise<LanJoinRequest | null>((resolve, reject) => {
        pendingNext = { resolve, reject };
      }),
  );
  (NativeModules as unknown as Record<string, unknown>).LanJoin = native;
});

afterEach(() => {
  delete (NativeModules as unknown as Record<string, unknown>).LanJoin;
});

describe('LAN join listener bridge', () => {
  it('pulls a request body through the handler and returns its response', async () => {
    const handler = jest.fn(async () => ({
      status: 200,
      body: { ok: true, deviceId: 'desktop-e2e' },
    }));
    const listener = await startLanListener(handler);

    expect(listener.status).toEqual({ address: '192.168.1.10', port: 1420 });
    expect(native.next).toHaveBeenCalledTimes(1);

    deliver({
      requestId: 'request-1',
      body: JSON.stringify({ sessionId: 'synthetic-session', token: 'synthetic-token' }),
    });
    await flush();

    expect(handler).toHaveBeenCalledWith({
      sessionId: 'synthetic-session',
      token: 'synthetic-token',
    });
    expect(native.respond).toHaveBeenCalledWith(
      'request-1',
      200,
      JSON.stringify({ ok: true, deviceId: 'desktop-e2e' }),
    );

    await listener.stop();
    expect(native.stop).toHaveBeenCalledTimes(1);
  });

  it('returns a token-free error for an unparseable body', async () => {
    const handler = jest.fn();
    const listener = await startLanListener(handler);

    deliver({ requestId: 'request-2', body: 'not-json' });
    await flush();

    expect(handler).not.toHaveBeenCalled();
    expect(native.respond).toHaveBeenCalledWith(
      'request-2',
      500,
      expect.not.stringContaining('not-json'),
    );
    await listener.stop();
  });

  it('stops polling when the native listener is stopped', async () => {
    const listener = await startLanListener(jest.fn());
    expect(native.next).toHaveBeenCalledTimes(1);

    await listener.stop();
    const callsAtStop = native.next.mock.calls.length;
    await flush();

    expect(native.next.mock.calls.length).toBe(callsAtStop);
  });

  it('refuses to start when there is no native listener', async () => {
    delete (NativeModules as unknown as Record<string, unknown>).LanJoin;

    await expect(startLanListener(jest.fn())).rejects.toBeInstanceOf(LanListenerError);
    expect(native.start).not.toHaveBeenCalled();
  });

  it('stops the native listener when there is no private LAN address', async () => {
    native.start.mockResolvedValue({ address: null, port: 1420 });

    await expect(startLanListener(jest.fn())).rejects.toMatchObject({ code: 'bind_failed' });
    expect(native.stop).toHaveBeenCalledTimes(1);
  });

  it('retries once when a fast role toggle races the previous stop', async () => {
    native.start
      .mockRejectedValueOnce(Object.assign(new Error('running'), { code: 'already_running' }))
      .mockResolvedValueOnce({ address: '192.168.1.10', port: 1420 });
    const listener = await startLanListener(jest.fn());

    expect(native.start).toHaveBeenCalledTimes(2);
    expect(native.stop).toHaveBeenCalledTimes(1);
    expect(listener.status).toEqual({ address: '192.168.1.10', port: 1420 });
    await listener.stop();
  });

  it('does not retry a genuine bind failure', async () => {
    native.start.mockRejectedValue(Object.assign(new Error('busy'), { code: 'bind_failed' }));

    await expect(startLanListener(jest.fn())).rejects.toMatchObject({ code: 'bind_failed' });
    expect(native.start).toHaveBeenCalledTimes(1);
    expect(native.stop).not.toHaveBeenCalled();
  });
});
