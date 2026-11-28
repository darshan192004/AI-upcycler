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
