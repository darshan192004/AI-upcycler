import type { ForwardInput, NativeEngine } from '@ai-upcycler/native-engine';
import {
  createWorkerRuntimeState,
  receiveLayers,
  releaseLayers,
  reportWorkerTelemetry,
  runForward,
  type WorkerDeviceInfo,
  type WorkerForwardResult,
  type WorkerLoadResult,
  type WorkerMasterTransport,
  type WorkerRuntimeState,
  type WorkerTelemetryResult,
  type WorkerUnloadResult,
} from './WorkerRuntime';

export type { WorkerDeviceInfo, WorkerMasterTransport } from './WorkerRuntime';

export interface WorkerServiceConfig {
  engine: NativeEngine;
  transport: WorkerMasterTransport;
  device: WorkerDeviceInfo;
  modelPath: string;
}

/**
 * Device-side composition of the native engine boundary and the master
 * transport. All IO is injected, so the same wiring runs under tests with the
 * deterministic engine and under React Native with the real bridge.
 */
export class WorkerService {
  private state: WorkerRuntimeState = createWorkerRuntimeState();

  constructor(private readonly config: WorkerServiceConfig) {}

  async onLayerPlan(rawPlan: unknown): Promise<WorkerLoadResult> {
    const result = await receiveLayers(
      this.config.engine,
      this.state,
      rawPlan,
      this.config.modelPath,
      this.config.device.deviceId,
    );
    if (result.ok) {
      this.state = result.state;
    }
    return result;
  }

  async onForwardRequest(input: ForwardInput): Promise<WorkerForwardResult> {
    return runForward(
      this.config.engine,
      this.state,
      this.config.transport,
      this.config.device,
      input,
    );
  }

  async onTelemetryRequest(now: Date = new Date()): Promise<WorkerTelemetryResult> {
    return reportWorkerTelemetry(
      this.config.engine,
      this.state,
      this.config.transport,
      this.config.device,
      now,
    );
  }

  async onUnload(): Promise<WorkerUnloadResult> {
    const result = await releaseLayers(this.config.engine, this.state);
    if (result.ok) {
      this.state = result.state;
    }
    return result;
  }

  getState(): WorkerRuntimeState {
    return this.state;
  }
}
