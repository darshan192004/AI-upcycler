import { parseWorkerHeartbeat, type WorkerHeartbeat } from '@ai-upcycler/protocol';
import type { MasterJoinEndpoint } from './masterJoinEndpoint';

/** Path the worker posts to. The base endpoint comes from the pairing payload. */
export const LAN_JOIN_PATH = '/join';

export interface LanJoinWireBody {
  sessionId: string;
  token: string;
  heartbeat: WorkerHeartbeat;
}

export interface LanJoinHttpResponse {
  status: number;
  body: {
    ok: boolean;
    code?: string;
    message?: string;
    deviceId?: string;
  };
}

export type LanJoinHandler = (
  input: unknown,
  now?: Date,
) => Promise<LanJoinHttpResponse>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseWireBody(input: unknown): LanJoinWireBody | null {
  if (
    !isRecord(input) ||
    typeof input.sessionId !== 'string' ||
    input.sessionId.length === 0 ||
    typeof input.token !== 'string' ||
    input.token.length === 0
  ) {
    return null;
  }
  let heartbeat: WorkerHeartbeat;
  try {
    heartbeat = parseWorkerHeartbeat(input.heartbeat);
  } catch {
    return null;
  }
  return { sessionId: input.sessionId, token: input.token, heartbeat };
}

/**
 * Pure master-side HTTP seam. A platform listener parses the request body and
 * sends the returned status/body; this function never touches a socket and
 * never includes the raw token in a response.
 */
export function createLanJoinHandler(endpoint: MasterJoinEndpoint): LanJoinHandler {
  return async (input: unknown, now?: Date): Promise<LanJoinHttpResponse> => {
    const body = parseWireBody(input);
    if (body === null) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'invalid_request',
          message: 'The worker details in this join request are invalid.',
        },
      };
    }
    const result = await endpoint.join(
      { sessionId: body.sessionId, rawToken: body.token, heartbeat: body.heartbeat },
      now,
    );
    if (result.ok) {
      return { status: 200, body: { ok: true, deviceId: result.device.deviceId } };
    }
    const status = result.code === 'invalid_request' ? 400 : result.code === 'duplicate_device' ? 409 : 401;
    return { status, body: { ok: false, code: result.code, message: result.message } };
  };
}

export interface LanJoinRequest {
  endpoint: string;
  sessionId: string;
  /** Presented once. Never logged, rendered, or persisted. */
  token: string;
  heartbeat: WorkerHeartbeat;
}

export interface LanJoinTransport {
  join(request: LanJoinRequest): Promise<void>;
}

export type LanJoinTransportErrorCode = 'invalid_endpoint' | 'unreachable' | 'rejected';

const TRANSPORT_MESSAGES: Record<LanJoinTransportErrorCode, string> = {
  invalid_endpoint: 'The master address in this pairing code is not usable.',
  unreachable: 'Could not reach the master on the local network.',
  rejected: 'The master did not accept this pairing code.',
};

/** Fixed, token-free messages; the server code/status stay in typed fields. */
export class LanJoinTransportError extends Error {
  readonly code: LanJoinTransportErrorCode;
  readonly status?: number;
  readonly reason?: string;

  constructor(code: LanJoinTransportErrorCode, status?: number, reason?: string) {
    super(TRANSPORT_MESSAGES[code]);
    this.name = 'LanJoinTransportError';
    this.code = code;
    this.status = status;
    this.reason = reason;
  }
}

/**
 * The base endpoint is already LAN-validated by the QR/OTP parser. This seam
 * only checks that it is a usable http(s) origin with an explicit port, then
 * posts to the join path. No token is logged or included in an error message.
 */
function joinUrl(endpoint: string): string {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new LanJoinTransportError('invalid_endpoint');
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.port === '' ||
    url.username !== '' ||
    url.password !== '' ||
    (url.pathname !== '' && url.pathname !== '/') ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    throw new LanJoinTransportError('invalid_endpoint');
  }
  return `${url.protocol}//${url.host}${LAN_JOIN_PATH}`;
}

export function createFetchJoinTransport(fetchImpl: typeof fetch = fetch): LanJoinTransport {
  return {
    async join(request: LanJoinRequest): Promise<void> {
      const url = joinUrl(request.endpoint);
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            sessionId: request.sessionId,
            token: request.token,
            heartbeat: request.heartbeat,
          }),
        });
      } catch {
        throw new LanJoinTransportError('unreachable');
      }
      if (response.status !== 200) {
        let reason: string | undefined;
        try {
          const body: unknown = await response.json();
          if (isRecord(body) && typeof body.code === 'string') {
            reason = body.code;
          }
        } catch {
          reason = undefined;
        }
        throw new LanJoinTransportError('rejected', response.status, reason);
      }
    },
  };
}
