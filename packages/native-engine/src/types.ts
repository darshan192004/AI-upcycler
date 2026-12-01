import type { PlacementPlan } from '@ai-upcycler/protocol';

export interface ForwardInput {
  requestId: string;
  prompt: string;
}

export interface ForwardOutput {
  requestId: string;
  token: string;
  final: boolean;
}

/**
 * Engine-owned snapshot reported to the master. Network telemetry (bandwidth)
 * belongs to the pairing/device state, not to the engine boundary.
 */
export interface EngineTelemetry {
  modelId: string | null;
  assignedLayers: number;
  ramBytes: number;
  observedAt: string;
}

export interface NativeEngine {
  load(modelPath: string): Promise<void>;
  placeLayers(plan: PlacementPlan): Promise<void>;
  forward(input: ForwardInput): Promise<ForwardOutput>;
  unload(): Promise<void>;
  telemetry(): Promise<EngineTelemetry>;
}
