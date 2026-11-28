import { describe, expect, it } from 'vitest';
import type { ClusterState, DeviceState } from './deviceState';
import {
  listOwnedModels,
  loadModel,
  planModelLoad,
  registerModel,
  unloadModel,
  type ModelCatalogState,
  type OwnedModel,
} from './modelCatalog';

const now = new Date('2026-11-28T12:00:00.000Z');

function makeModel(overrides: Partial<OwnedModel> = {}): OwnedModel {
  return {
    modelId: 'gemma-3-4b-q4',
    name: 'Gemma 3 4B Q4',
    path: 'D:/models/gemma-3-4b-q4.gguf',
    bytes: 1_000,
    totalLayers: 4,
    ownerDeviceId: 'master-1',
    ...overrides,
  };
}

function makeDevice(overrides: Partial<DeviceState> = {}): DeviceState {
  return {
    deviceId: 'worker-1',
    name: 'Synthetic Phone',
    role: 'worker',
    health: 'healthy',
    ramBytes: 600,
    bandwidthMbps: 100,
    sessionId: 'session-1',
    observedAt: now.toISOString(),
    ...overrides,
  };
}

function makeCatalog(models: OwnedModel[] = [makeModel()]): ModelCatalogState {
  return { models, activePlan: null };
}

function makeCluster(devices: DeviceState[] = [makeDevice()]): ClusterState {
  return { devices, sessions: [] };
}

describe('listOwnedModels', () => {
  it('shows only models owned by the master, sorted by name', () => {
    const state = makeCatalog([
      makeModel({ modelId: 'zeta', name: 'Zeta', ownerDeviceId: 'master-1' }),
      makeModel({ modelId: 'remote', name: 'Remote', ownerDeviceId: 'worker-1' }),
      makeModel({ modelId: 'alpha', name: 'Alpha', ownerDeviceId: 'master-1' }),
    ]);

    expect(listOwnedModels(state, 'master-1').map((model) => model.modelId)).toEqual([
      'alpha',
      'zeta',
    ]);
  });
});

describe('registerModel', () => {
  it('adds a model with a local GGUF path', () => {
    const result = registerModel(makeCatalog([]), makeModel(), now);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.state.models[0]).toEqual(makeModel());
  });

  it.each([
    ['modelId', { modelId: '' }],
    ['name', { name: '' }],
    ['path', { path: '' }],
    ['bytes', { bytes: -1 }],
    ['totalLayers', { totalLayers: 0 }],
    ['ownerDeviceId', { ownerDeviceId: '' }],
  ])('rejects invalid %s', (_label, overrides) => {
    const result = registerModel(makeCatalog([]), makeModel(overrides), now);
    expect(result).toMatchObject({ ok: false, code: 'invalid_model' });
  });

  it('rejects duplicate model ids', () => {
    expect(registerModel(makeCatalog(), makeModel(), now)).toMatchObject({
      ok: false,
      code: 'duplicate_model',
    });
  });
});

describe('planModelLoad', () => {
  it('calls the real planner with healthy workers only and returns a valid split plan', () => {
    const cluster = makeCluster([
      makeDevice({ deviceId: 'worker-1' }),
      makeDevice({
        deviceId: 'worker-2',
        name: 'Desktop',
        ramBytes: 600,
        bandwidthMbps: 100,
      }),
      makeDevice({ deviceId: 'offline-1', health: 'offline', ramBytes: 900 }),
      makeDevice({ deviceId: 'master-1', role: 'master', ramBytes: 900 }),
    ]);

    const result = planModelLoad({
      state: makeCatalog(),
      cluster,
      modelId: 'gemma-3-4b-q4',
      masterDeviceId: 'master-1',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.state.activePlan).toEqual({
      modelId: 'gemma-3-4b-q4',
      totalLayers: 4,
      assignments: [
        { deviceId: 'worker-1', startLayer: 0, endLayer: 2, bytes: 500 },
        { deviceId: 'worker-2', startLayer: 2, endLayer: 4, bytes: 500 },
      ],
      unallocatedBytes: 0,
    });
    expect(result.commands).toEqual([
      { type: 'load_layers', deviceId: 'worker-1', modelId: 'gemma-3-4b-q4', startLayer: 0, endLayer: 2, bytes: 500 },
      { type: 'load_layers', deviceId: 'worker-2', modelId: 'gemma-3-4b-q4', startLayer: 2, endLayer: 4, bytes: 500 },
    ]);
  });

  it('rejects a model owned by another device', () => {
    expect(
      planModelLoad({
        state: makeCatalog([makeModel({ ownerDeviceId: 'other-master' })]),
        cluster: makeCluster(),
        modelId: 'gemma-3-4b-q4',
        masterDeviceId: 'master-1',
      }),
    ).toMatchObject({ ok: false, code: 'wrong_owner' });
  });

  it('rejects an unknown model', () => {
    expect(
      planModelLoad({
        state: makeCatalog(),
        cluster: makeCluster(),
        modelId: 'missing',
        masterDeviceId: 'master-1',
      }),
    ).toMatchObject({ ok: false, code: 'unknown_model' });
  });

  it('returns a typed planning failure on insufficient worker capacity', () => {
    const cluster = makeCluster([makeDevice({ ramBytes: 100 })]);
    expect(
      planModelLoad({
        state: makeCatalog(),
        cluster,
        modelId: 'gemma-3-4b-q4',
        masterDeviceId: 'master-1',
      }),
    ).toMatchObject({ ok: false, code: 'planning_failed' });
  });
});

describe('loadModel', () => {
  it('publishes the planned state and layer commands', () => {
    const result = loadModel({
      state: makeCatalog(),
      cluster: makeCluster([makeDevice({ ramBytes: 1200 })]),
      modelId: 'gemma-3-4b-q4',
      masterDeviceId: 'master-1',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.plan.assignments).toHaveLength(1);
    expect(result.commands[0]?.type).toBe('load_layers');
    expect(result.state.activePlan?.modelId).toBe('gemma-3-4b-q4');
  });
});

describe('unloadModel', () => {
  it('clears master state and emits one unload command per assigned worker', () => {
    const loaded = loadModel({
      state: makeCatalog(),
      cluster: makeCluster([
        makeDevice({ deviceId: 'worker-1', ramBytes: 600 }),
        makeDevice({ deviceId: 'worker-2', ramBytes: 600 }),
      ]),
      modelId: 'gemma-3-4b-q4',
      masterDeviceId: 'master-1',
    });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) {
      return;
    }

    const result = unloadModel(loaded.state);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.state.activePlan).toBeNull();
    expect(result.commands).toEqual([
      { type: 'unload_layers', deviceId: 'worker-1', modelId: 'gemma-3-4b-q4' },
      { type: 'unload_layers', deviceId: 'worker-2', modelId: 'gemma-3-4b-q4' },
    ]);
    expect(loaded.state.activePlan).not.toBeNull();
  });

  it('reports a typed failure when no model is loaded', () => {
    expect(unloadModel(makeCatalog())).toMatchObject({ ok: false, code: 'no_active_model' });
  });
});
