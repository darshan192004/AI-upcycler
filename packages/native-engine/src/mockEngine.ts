import type { PlacementPlan } from '@ai-upcycler/protocol';
import type {
  EngineTelemetry,
  ForwardInput,
  ForwardOutput,
  NativeEngine,
} from './types';

export type EngineCommand =
  | { kind: 'load'; modelPath: string }
  | { kind: 'placeLayers'; plan: PlacementPlan }
  | { kind: 'telemetry' }
  | { kind: 'forward'; requestId: string }
  | { kind: 'unload' };

export class MockNativeEngine implements NativeEngine {
  readonly commands: EngineCommand[] = [];
  private modelId: string | null = null;
  private assignedLayers = 0;
  private ramBytes = 0;

  async load(modelPath: string): Promise<void> {
    this.commands.push({ kind: 'load', modelPath });
    this.modelId = modelPath.split('/').pop()?.replace(/\.gguf$/i, '') ?? modelPath;
  }

  async placeLayers(plan: PlacementPlan): Promise<void> {
    this.commands.push({ kind: 'placeLayers', plan });
    this.modelId = plan.modelId;
    // The planner emits half-open ranges: [startLayer, endLayer).
    this.assignedLayers = plan.assignments.reduce(
      (total, assignment) => total + Math.max(0, assignment.endLayer - assignment.startLayer),
      0,
    );
    this.ramBytes = plan.assignments.reduce((total, assignment) => total + assignment.bytes, 0);
  }

  async forward(input: ForwardInput): Promise<ForwardOutput> {
    this.commands.push({ kind: 'forward', requestId: input.requestId });
    return { requestId: input.requestId, token: 'synthetic-token', final: true };
  }

  async unload(): Promise<void> {
    this.commands.push({ kind: 'unload' });
    this.modelId = null;
    this.assignedLayers = 0;
    this.ramBytes = 0;
  }

  async telemetry(now: Date = new Date()): Promise<EngineTelemetry> {
    this.commands.push({ kind: 'telemetry' });
    return {
      modelId: this.modelId,
      assignedLayers: this.assignedLayers,
      ramBytes: this.ramBytes,
      observedAt: now.toISOString(),
    };
  }
}
