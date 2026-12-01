import type { LayerAssignment, PlacementPlan } from '@ai-upcycler/protocol';

export interface WorkerCapacity {
  deviceId: string;
  ramBytes: number;
  bandwidthMbps: number;
}

export interface PlanLayersInput {
  modelId: string;
  modelBytes: number;
  totalLayers: number;
  workers: WorkerCapacity[];
  reservedRamBytes?: number;
}

export interface LayerPlanResult extends PlacementPlan {
  unallocatedBytes: number;
}

export class LayerPlannerError extends Error {
  readonly code: 'invalid_input' | 'insufficient_capacity';

  constructor(code: 'invalid_input' | 'insufficient_capacity', message: string) {
    super(message);
    this.name = 'LayerPlannerError';
    this.code = code;
  }
}

interface AllocatedWorker {
  capacity: WorkerCapacity;
  usableBytes: number;
  weight: number;
  bytes: number;
}

function usableBytesFor(worker: WorkerCapacity, reservedRamBytes: number): number {
  return Math.max(0, Math.floor(worker.ramBytes - reservedRamBytes));
}

function isNonNegativeFinite(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function mergeToLayerCount(workers: AllocatedWorker[], target: number): AllocatedWorker[] {
  const merged = workers.map((worker) => ({ ...worker }));
  while (merged.length > target) {
    const donorIndex = merged
      .map((worker, index) => ({ worker, index }))
      .sort((left, right) => left.worker.bytes - right.worker.bytes || left.index - right.index)[0]!.index;
    let bytesToMove = merged[donorIndex]!.bytes;
    const recipients = merged
      .map((worker, index) => ({ worker, index }))
      .filter((item) => item.index !== donorIndex)
      .map((item) => ({
        index: item.index,
        room: item.worker.usableBytes - item.worker.bytes,
      }))
      .sort((left, right) => right.room - left.room || left.index - right.index);
    for (const recipient of recipients) {
      if (bytesToMove === 0) {
        break;
      }
      const moved = Math.min(merged[recipient.index]!.usableBytes - merged[recipient.index]!.bytes, bytesToMove);
      merged[recipient.index]!.bytes += moved;
      bytesToMove -= moved;
    }
    if (bytesToMove > 0) {
      throw new LayerPlannerError(
        'insufficient_capacity',
        'cannot place model layers within the available device capacity',
      );
    }
    merged.splice(donorIndex, 1);
  }
  return merged;
}

function distributeLayers(
  workers: AllocatedWorker[],
  modelBytes: number,
  totalLayers: number,
): number[] {
  const counts = workers.map(() => 1);
  const extraLayers = totalLayers - counts.length;
  if (extraLayers === 0) {
    return counts;
  }
  const exact = workers.map((worker) => (worker.bytes / modelBytes) * extraLayers);
  const floors = exact.map((value) => Math.floor(value));
  floors.forEach((value, index) => {
    counts[index] = counts[index]! + value;
  });
  let leftover = extraLayers - floors.reduce((sum, value) => sum + value, 0);
  const byRemainder = workers
    .map((_, index) => index)
    .sort((left, right) => {
      const leftRemainder = exact[left]! - floors[left]!;
      const rightRemainder = exact[right]! - floors[right]!;
      return rightRemainder - leftRemainder || left - right;
    });
  for (let index = 0; leftover > 0; index += 1, leftover -= 1) {
    counts[byRemainder[index % byRemainder.length]!]! += 1;
  }
  return counts;
}

export function planLayers(input: PlanLayersInput): LayerPlanResult {
  const reserved = input.reservedRamBytes ?? 0;
  if (
    !Number.isFinite(input.modelBytes) ||
    input.modelBytes <= 0 ||
    !Number.isInteger(input.totalLayers) ||
    input.totalLayers <= 0 ||
    !isNonNegativeFinite(reserved)
  ) {
    throw new LayerPlannerError('invalid_input', 'modelBytes and totalLayers must be positive');
  }
  if (input.workers.length === 0) {
    throw new LayerPlannerError('insufficient_capacity', 'no workers available');
  }
  for (const worker of input.workers) {
    if (
      worker.deviceId.length === 0 ||
      !isNonNegativeFinite(worker.ramBytes) ||
      !isNonNegativeFinite(worker.bandwidthMbps)
    ) {
      throw new LayerPlannerError('invalid_input', 'worker capacity must be non-negative and named');
    }
  }

  const allocated: AllocatedWorker[] = input.workers.map((capacity) => {
    const usableBytes = usableBytesFor(capacity, reserved);
    return {
      capacity,
      usableBytes,
      weight: usableBytes * Math.sqrt(Math.max(capacity.bandwidthMbps, 1)),
      bytes: 0,
    };
  });
  const totalUsable = allocated.reduce((sum, worker) => sum + worker.usableBytes, 0);
  if (totalUsable < input.modelBytes) {
    throw new LayerPlannerError(
      'insufficient_capacity',
      `available ${totalUsable} bytes is less than model ${input.modelBytes} bytes`,
    );
  }

  const totalWeight = allocated.reduce((sum, worker) => sum + worker.weight, 0);
  for (const worker of allocated) {
    worker.bytes = Math.min(
      worker.usableBytes,
      Math.floor((worker.weight / totalWeight) * input.modelBytes),
    );
  }
  let remaining = input.modelBytes - allocated.reduce((sum, worker) => sum + worker.bytes, 0);
  for (let index = 0; remaining > 0 && index < allocated.length; index += 1) {
    const worker = allocated[index]!;
    const add = Math.min(worker.usableBytes - worker.bytes, remaining);
    worker.bytes += add;
    remaining -= add;
  }

  const active = mergeToLayerCount(
    allocated.filter((worker) => worker.bytes > 0),
    input.totalLayers,
  );
  const layerCounts = distributeLayers(active, input.modelBytes, input.totalLayers);
  let cursor = 0;
  const assignments: LayerAssignment[] = active.map((worker, index) => {
    const startLayer = cursor;
    cursor += layerCounts[index]!;
    return {
      deviceId: worker.capacity.deviceId,
      startLayer,
      endLayer: cursor,
      bytes: worker.bytes,
    };
  });

  return {
    modelId: input.modelId,
    totalLayers: input.totalLayers,
    assignments,
    unallocatedBytes: remaining,
  };
}
