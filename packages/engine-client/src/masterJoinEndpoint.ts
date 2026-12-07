import type { ClusterState } from './deviceState';
import { handleMasterJoin, type MasterJoinRequest, type MasterJoinResult } from './masterJoin';

/**
 * Stateful seam a LAN listener can delegate to. The endpoint owns the master's
 * cluster state: a successful join is committed, a failed join leaves the
 * state untouched. It performs no IO and opens no socket, so the transport
 * remains a separate, platform-owned concern.
 */
export interface MasterJoinEndpoint {
  getState(): ClusterState;
  join(request: MasterJoinRequest, now?: Date): Promise<MasterJoinResult>;
}

export function createMasterJoinEndpoint(
  initialState: ClusterState,
  defaultNow: Date = new Date(),
): MasterJoinEndpoint {
  let state = initialState;
  return {
    getState: (): ClusterState => state,
    join: async (request: MasterJoinRequest, now: Date = defaultNow): Promise<MasterJoinResult> => {
      const result = await handleMasterJoin(state, request, now);
      if (result.ok) {
        state = result.state;
      }
      return result;
    },
  };
}

/** Live state owned by the app shell, not captured once at startup. */
export interface MasterJoinStateSource {
  getState(): ClusterState;
  commitState(next: ClusterState): void;
}

/**
 * Endpoint adapter for a listener that starts before the first pairing code is
 * generated. It reads the current state on every join, so a code registered
 * after the listener started is still redeemable, and commits a successful join
 * back to the caller. Failures never commit.
 */
export function createLiveMasterJoinEndpoint(
  source: MasterJoinStateSource,
): MasterJoinEndpoint {
  return {
    getState: (): ClusterState => source.getState(),
    join: async (request: MasterJoinRequest, now: Date = new Date()): Promise<MasterJoinResult> => {
      const result = await handleMasterJoin(source.getState(), request, now);
      if (result.ok) {
        source.commitState(result.state);
      }
      return result;
    },
  };
}
