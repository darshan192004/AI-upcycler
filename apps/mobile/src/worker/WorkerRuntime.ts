import type { ForwardInput, ForwardOutput, NativeEngine } from '@ai-upcycler/native-engine';
import {
  parseChatChunk,
  parsePlacementPlan,
  parseWorkerHeartbeat,
  type ChatChunk,
  type LayerAssignment,
  type PlacementPlan,
  type WorkerHeartbeat,
} from '@ai-upcycler/protocol';

export interface WorkerDeviceInfo {
  deviceId: string;
  name: string;
  bandwidthMbps: number;
}

export interface WorkerRuntimeState {
  plan: PlacementPlan | null;
  modelPath: string | null;
}

export interface WorkerMasterTransport {
  publishChunk(chunk: ChatChunk): Promise<void>;
  publishHeartbeat(heartbeat: WorkerHeartbeat): Promise<void>;
}

export type WorkerLoadResult =
  | { ok: true; state: WorkerRuntimeState; assignment: LayerAssignment }
  | { ok: false; code: 'invalid_plan' | 'engine_failed'; message: string };

export type WorkerForwardResult =
  | { ok: true; output: ForwardOutput }
  | { ok: false; code: 'not_loaded' | 'engine_failed' | 'transport_failed'; message: string };

export type WorkerTelemetryResult =
  | { ok: true; heartbeat: WorkerHeartbeat }
  | {
      ok: false;
      code: 'invalid_telemetry' | 'engine_failed' | 'transport_failed';
      message: string;
    };

export type WorkerUnloadResult =
  | { ok: true; state: WorkerRuntimeState }
  | { ok: false; code: 'engine_failed'; message: string };

const MESSAGES = {
  invalid_plan: 'The split plan is invalid or has no layers for this device.',
  engine_failed: 'The local engine could not complete the request.',
  not_loaded: 'Layers must be loaded before this device can run a forward pass.',
  transport_failed: 'The master could not be reached. Check the local network connection.',
  invalid_telemetry: 'This device could not measure its engine state.',
} as const;

export function createWorkerRuntimeState(): WorkerRuntimeState {
  return { plan: null, modelPath: null };
}

export async function receiveLayers(
  engine: NativeEngine,
  state: WorkerRuntimeState,
  rawPlan: unknown,
  modelPath: string,
  deviceId: string,
  _now: Date = new Date(),
): Promise<WorkerLoadResult> {
  let plan: PlacementPlan;
  let assignment: LayerAssignment | undefined;
  try {
    plan = parsePlacementPlan(rawPlan);
    assignment = plan.assignments.find((candidate) => candidate.deviceId === deviceId);
  } catch {
    return { ok: false, code: 'invalid_plan', message: MESSAGES.invalid_plan };
  }
  if (assignment === undefined) {
    return { ok: false, code: 'invalid_plan', message: MESSAGES.invalid_plan };
  }

  try {
    await engine.load(modelPath);
    // A worker places only its own layers; the full plan is master-owned state.
    await engine.placeLayers({ ...plan, assignments: [assignment] });
  } catch {
    return { ok: false, code: 'engine_failed', message: MESSAGES.engine_failed };
  }
  return { ok: true, state: { plan, modelPath }, assignment };
}

export async function runForward(
  engine: NativeEngine,
  state: WorkerRuntimeState,
  transport: WorkerMasterTransport,
  device: WorkerDeviceInfo,
  input: ForwardInput,
): Promise<WorkerForwardResult> {
  if (state.plan === null) {
    return { ok: false, code: 'not_loaded', message: MESSAGES.not_loaded };
  }

  let output: ForwardOutput;
  let chunk: ChatChunk;
  try {
    output = await engine.forward(input);
    chunk = parseChatChunk({
      requestId: output.requestId,
      deviceId: device.deviceId,
      token: output.token,
      final: output.final,
    });
  } catch {
    return { ok: false, code: 'engine_failed', message: MESSAGES.engine_failed };
  }

  try {
    await transport.publishChunk(chunk);
  } catch {
    return { ok: false, code: 'transport_failed', message: MESSAGES.transport_failed };
  }
  return { ok: true, output };
}

export async function reportWorkerTelemetry(
  engine: NativeEngine,
  _state: WorkerRuntimeState,
  transport: WorkerMasterTransport,
  device: WorkerDeviceInfo,
  now: Date = new Date(),
): Promise<WorkerTelemetryResult> {
  let ramBytes: number;
  try {
    const telemetry = await engine.telemetry();
    ramBytes = telemetry.ramBytes;
  } catch {
    return { ok: false, code: 'engine_failed', message: MESSAGES.engine_failed };
  }

  let heartbeat: WorkerHeartbeat;
  try {
    heartbeat = parseWorkerHeartbeat({
      deviceId: device.deviceId,
      name: device.name,
      role: 'worker',
      ramBytes,
      bandwidthMbps: device.bandwidthMbps,
      observedAt: now.toISOString(),
    });
  } catch {
    return { ok: false, code: 'invalid_telemetry', message: MESSAGES.invalid_telemetry };
  }

  try {
    await transport.publishHeartbeat(heartbeat);
  } catch {
    return { ok: false, code: 'transport_failed', message: MESSAGES.transport_failed };
  }
  return { ok: true, heartbeat };
}

export async function releaseLayers(
  engine: NativeEngine,
  state: WorkerRuntimeState,
): Promise<WorkerUnloadResult> {
  if (state.plan === null) {
    return { ok: true, state };
  }
  try {
    await engine.unload();
  } catch {
    return { ok: false, code: 'engine_failed', message: MESSAGES.engine_failed };
  }
  return { ok: true, state: createWorkerRuntimeState() };
}
