import { NativeModules } from 'react-native';
import type { LanJoinHandler, LanJoinHttpResponse } from '@ai-upcycler/engine-client';

/** The port the master listener binds unless a caller overrides it. */
export const LAN_JOIN_DEFAULT_PORT = 1420;

interface LanJoinRequest {
  requestId: string;
  body: string;
}

interface LanJoinNativeModule {
  start(port: number): Promise<{ address: string | null; port: number }>;
  stop(): Promise<void>;
  respond(requestId: string, status: number, body: string): Promise<void>;
  next(): Promise<LanJoinRequest | null>;
}

export type LanListenerErrorCode = 'unavailable' | 'bind_failed';

const MESSAGES: Record<LanListenerErrorCode, string> = {
  unavailable: 'This build has no LAN join listener, so pairing cannot succeed.',
  bind_failed: 'The LAN join listener could not start on this network.',
};

export class LanListenerError extends Error {
  readonly code: LanListenerErrorCode;

  constructor(code: LanListenerErrorCode) {
    super(MESSAGES[code]);
    this.name = 'LanListenerError';
    this.code = code;
  }
}

export interface LanListenerStatus {
  /** Private IPv4 address workers can reach, for example `192.168.1.10`. */
  address: string;
  port: number;
}

export interface LanListener {
  status: LanListenerStatus;
  stop(): Promise<void>;
}

function nativeModule(): LanJoinNativeModule | null {
  const candidate: unknown = (NativeModules as Record<string, unknown>).LanJoin;
  if (
    candidate === null ||
    typeof candidate !== 'object' ||
    typeof (candidate as LanJoinNativeModule).start !== 'function'
  ) {
    return null;
  }
  return candidate as LanJoinNativeModule;
}

const FALLBACK_RESPONSE: LanJoinHttpResponse = {
  status: 500,
  body: {
    ok: false,
    code: 'internal_error',
    message: 'The master could not process this join request.',
  },
};

/**
 * Bind the platform listener and route each request body through the tested
 * pure handler. The module never sees a token in JS logs; the response body is
 * the same token-free shape `createLanJoinHandler` returns.
 *
 * Native event emitters do not dispatch under the bridgeless (New
 * Architecture) runtime, so the bridge pulls one request at a time with a
 * long-poll promise instead of subscribing to an event.
 */
export async function startLanListener(
  handler: LanJoinHandler,
  port: number = LAN_JOIN_DEFAULT_PORT,
): Promise<LanListener> {
  const native = nativeModule();
  if (native === null) {
    throw new LanListenerError('unavailable');
  }

  let bound: { address: string | null; port: number };
  try {
    bound = await native.start(port);
  } catch (error) {
    // A fast role toggle can race the previous stop across the bridge. The
    // native module reports `already_running`; stop once and bind again.
    if ((error as { code?: string } | null)?.code !== 'already_running') {
      throw new LanListenerError('bind_failed');
    }
    await native.stop().catch(() => undefined);
    try {
      bound = await native.start(port);
    } catch {
      throw new LanListenerError('bind_failed');
    }
  }

  if (bound.address === null || bound.address.length === 0) {
    await native.stop().catch(() => undefined);
    throw new LanListenerError('bind_failed');
  }

  let stopped = false;

  const pump = async (): Promise<void> => {
    while (!stopped) {
      let request: LanJoinRequest | null;
      try {
        request = await native.next();
      } catch {
        // The native listener stopped and rejected the waiting poll.
        return;
      }
      if (stopped) return;
      if (request === null) {
        // A newer JS context displaced this poll; stop rather than steal it back.
        return;
      }

      let response: LanJoinHttpResponse;
      try {
        response = await handler(JSON.parse(request.body) as unknown);
      } catch {
        response = FALLBACK_RESPONSE;
      }

      await native
        .respond(request.requestId, response.status, JSON.stringify(response.body))
        .catch(() => undefined);
    }
  };

  void pump();

  return {
    status: { address: bound.address, port: bound.port },
    async stop(): Promise<void> {
      stopped = true;
      await native.stop().catch(() => undefined);
    },
  };
}
