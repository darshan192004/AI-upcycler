import { planLayers } from '@ai-upcycler/layer-planner';
import { parsePlacementPlan, type PlacementPlan } from '@ai-upcycler/protocol';
import type { ClusterState } from './deviceState';

export interface OwnedModel {
  modelId: string;
  name: string;
  path: string;
  bytes: number;
  totalLayers: number;
  ownerDeviceId: string;
}

export interface ActivePlacementPlan extends PlacementPlan {
  unallocatedBytes: number;
}

export interface ModelCatalogState {
  models: OwnedModel[];
  activePlan: ActivePlacementPlan | null;
}

export interface LoadLayerCommand {
  type: 'load_layers';
  deviceId: string;
  modelId: string;
  startLayer: number;
  endLayer: number;
  bytes: number;
}

export interface UnloadLayerCommand {
  type: 'unload_layers';
  deviceId: string;
  modelId: string;
}

export interface PlanModelLoadInput {
  state: ModelCatalogState;
  cluster: ClusterState;
  modelId: string;
  masterDeviceId: string;
  reservedRamBytes?: number;
}

export type CatalogMutationResult =
  | { ok: true; state: ModelCatalogState }
  | { ok: false; code: 'invalid_model' | 'duplicate_model'; message: string };

export type LoadModelResult =
  | { ok: true; state: ModelCatalogState; plan: ActivePlacementPlan; commands: LoadLayerCommand[] }
  | {
      ok: false;
      code: 'unknown_model' | 'wrong_owner' | 'planning_failed';
      message: string;
    };

export type UnloadModelResult =
  | { ok: true; state: ModelCatalogState; commands: UnloadLayerCommand[] }
  | { ok: false; code: 'no_active_model'; message: string };

const MESSAGES = {
  invalid_model: 'Model details are invalid. Check the file, size, and layer count.',
  duplicate_model: 'That model is already in the catalog.',
  unknown_model: 'That model is not in this master’s catalog.',
  wrong_owner: 'Only the device that owns a model can load it.',
  planning_failed:
    'The paired workers do not have enough capacity for this model. Pair another worker or use a smaller model.',
  no_active_model: 'No model is currently loaded.',
} as const;

function isOwnedModel(value: OwnedModel): boolean {
  return (
    value.modelId.length > 0 &&
    value.name.length > 0 &&
    value.path.length > 0 &&
    Number.isFinite(value.bytes) &&
    value.bytes > 0 &&
    Number.isInteger(value.totalLayers) &&
    value.totalLayers > 0 &&
    value.ownerDeviceId.length > 0
  );
}

export function listOwnedModels(state: ModelCatalogState, masterDeviceId: string): OwnedModel[] {
  return state.models
    .filter((model) => model.ownerDeviceId === masterDeviceId)
    .sort((a, b) => a.name.localeCompare(b.name) || a.modelId.localeCompare(b.modelId));
}

export function registerModel(
  state: ModelCatalogState,
  model: OwnedModel,
  _now: Date = new Date(),
): CatalogMutationResult {
  if (!isOwnedModel(model)) {
    return { ok: false, code: 'invalid_model', message: MESSAGES.invalid_model };
  }
  if (state.models.some((candidate) => candidate.modelId === model.modelId)) {
    return { ok: false, code: 'duplicate_model', message: MESSAGES.duplicate_model };
  }
  return { ok: true, state: { ...state, models: [...state.models, model] } };
}

export function planModelLoad(input: PlanModelLoadInput): LoadModelResult {
  const model = input.state.models.find((candidate) => candidate.modelId === input.modelId);
  if (model === undefined) {
    return { ok: false, code: 'unknown_model', message: MESSAGES.unknown_model };
  }
  if (model.ownerDeviceId !== input.masterDeviceId) {
    return { ok: false, code: 'wrong_owner', message: MESSAGES.wrong_owner };
  }

  const workers = input.cluster.devices
    .filter(
      (device) =>
        device.role === 'worker' &&
        (device.health === 'healthy' || device.health === 'degraded'),
    )
    .map((device) => ({
      deviceId: device.deviceId,
      ramBytes: device.ramBytes,
      bandwidthMbps: device.bandwidthMbps,
    }));

  let plan: ActivePlacementPlan;
  try {
    const planned = planLayers({
      modelId: model.modelId,
      modelBytes: model.bytes,
      totalLayers: model.totalLayers,
      workers,
      reservedRamBytes: input.reservedRamBytes,
    });
    plan = { ...parsePlacementPlan(planned), unallocatedBytes: planned.unallocatedBytes };
  } catch {
    return { ok: false, code: 'planning_failed', message: MESSAGES.planning_failed };
  }

  const commands: LoadLayerCommand[] = plan.assignments.map((assignment) => ({
    type: 'load_layers',
    deviceId: assignment.deviceId,
    modelId: plan.modelId,
    startLayer: assignment.startLayer,
    endLayer: assignment.endLayer,
    bytes: assignment.bytes,
  }));
  return { ok: true, state: { ...input.state, activePlan: plan }, plan, commands };
}

export function loadModel(input: PlanModelLoadInput): LoadModelResult {
  return planModelLoad(input);
}

export function unloadModel(state: ModelCatalogState): UnloadModelResult {
  const plan = state.activePlan;
  if (plan === null) {
    return { ok: false, code: 'no_active_model', message: MESSAGES.no_active_model };
  }
  const commands: UnloadLayerCommand[] = plan.assignments.map((assignment) => ({
    type: 'unload_layers',
    deviceId: assignment.deviceId,
    modelId: plan.modelId,
  }));
  return { ok: true, state: { ...state, activePlan: null }, commands };
}
