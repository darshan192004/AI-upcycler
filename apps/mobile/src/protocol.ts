import type { DeviceRole } from '@ai-upcycler/protocol';

export type {
  ChatChunk,
  DeviceRole,
  GenerationEvent,
  PairingSession,
  PlacementPlan,
  WorkerHeartbeat,
} from '@ai-upcycler/protocol';
export {
  parseChatChunk,
  parseGenerationEvent,
  parsePairingSession,
  parsePlacementPlan,
  parseWorkerHeartbeat,
} from '@ai-upcycler/protocol';

export const initialRole: DeviceRole = 'off';
