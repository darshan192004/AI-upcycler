export type DeviceRole = 'master' | 'worker' | 'off';
export type PairingKind = 'qr' | 'otp';

export interface PairingSession {
  id: string;
  kind: PairingKind;
  expiresAt: string;
  tokenHash: string;
}

export interface WorkerHeartbeat {
  deviceId: string;
  name: string;
  role: Extract<DeviceRole, 'worker'>;
  ramBytes: number;
  bandwidthMbps: number;
  observedAt: string;
}

export interface LayerAssignment {
  deviceId: string;
  startLayer: number;
  endLayer: number;
  bytes: number;
}

export interface PlacementPlan {
  modelId: string;
  totalLayers: number;
  assignments: LayerAssignment[];
}

export interface ChatChunk {
  requestId: string;
  deviceId: string;
  token: string;
  final: boolean;
}

export type GenerationSize = '1024x1024' | '1024x1536' | '1536x1024';
export type GenerationMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export interface GenerationRequest {
  requestId: string;
  prompt: string;
  provider: string;
  size: GenerationSize;
}

export interface GenerationStarted {
  kind: 'started';
  requestId: string;
  deviceId: string;
  startedAt: string;
}

export interface GenerationImage {
  kind: 'image';
  requestId: string;
  imageId: string;
  mimeType: GenerationMimeType;
  bytes: number;
  base64: string;
}

export interface GenerationFailed {
  kind: 'failed';
  requestId: string;
  deviceId: string;
  code: string;
  message: string;
  failedAt: string;
}

export type GenerationEvent = GenerationStarted | GenerationImage | GenerationFailed;

const GENERATION_SIZES = ['1024x1024', '1024x1536', '1536x1024'] as const;
const GENERATION_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export class ProtocolError extends Error {
  readonly field: string;

  constructor(field: string) {
    super(`invalid protocol message: ${field}`);
    this.name = 'ProtocolError';
    this.field = field;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ProtocolError(field);
  }
  return value;
}

function requireFiniteNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new ProtocolError(field);
  }
  return value;
}

function requireIsoDate(value: unknown, field: string): string {
  const text = requireString(value, field);
  if (!Number.isFinite(Date.parse(text))) {
    throw new ProtocolError(field);
  }
  return text;
}

function requireMember<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T {
  if (typeof value !== 'string') {
    throw new ProtocolError(field);
  }
  const member = allowed.find((candidate) => candidate === value);
  if (member === undefined) {
    throw new ProtocolError(field);
  }
  return member;
}

function requireNonNegativeInteger(value: unknown, field: string): number {
  const number = requireFiniteNumber(value, field);
  if (!Number.isInteger(number)) {
    throw new ProtocolError(field);
  }
  return number;
}

export function parsePairingSession(input: unknown): PairingSession {
  if (!isRecord(input)) {
    throw new ProtocolError('pairingSession');
  }
  const kind = input.kind;
  if (kind !== 'qr' && kind !== 'otp') {
    throw new ProtocolError('kind');
  }
  return {
    id: requireString(input.id, 'id'),
    kind,
    expiresAt: requireIsoDate(input.expiresAt, 'expiresAt'),
    tokenHash: requireString(input.tokenHash, 'tokenHash'),
  };
}

export function parseWorkerHeartbeat(input: unknown): WorkerHeartbeat {
  if (!isRecord(input) || input.role !== 'worker') {
    throw new ProtocolError('role');
  }
  return {
    deviceId: requireString(input.deviceId, 'deviceId'),
    name: requireString(input.name, 'name'),
    role: 'worker',
    ramBytes: requireFiniteNumber(input.ramBytes, 'ramBytes'),
    bandwidthMbps: requireFiniteNumber(input.bandwidthMbps, 'bandwidthMbps'),
    observedAt: requireIsoDate(input.observedAt, 'observedAt'),
  };
}

export function parsePlacementPlan(input: unknown): PlacementPlan {
  if (!isRecord(input) || !Array.isArray(input.assignments)) {
    throw new ProtocolError('assignments');
  }
  const totalLayers = requireFiniteNumber(input.totalLayers, 'totalLayers');
  if (!Number.isInteger(totalLayers) || totalLayers === 0) {
    throw new ProtocolError('totalLayers');
  }
  const assignments = input.assignments.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new ProtocolError(`assignments[${index}]`);
    }
    const startLayer = requireFiniteNumber(raw.startLayer, 'startLayer');
    const endLayer = requireFiniteNumber(raw.endLayer, 'endLayer');
    if (!Number.isInteger(startLayer) || !Number.isInteger(endLayer) || endLayer <= startLayer) {
      throw new ProtocolError(`assignments[${index}].endLayer`);
    }
    return {
      deviceId: requireString(raw.deviceId, 'deviceId'),
      startLayer,
      endLayer,
      bytes: requireFiniteNumber(raw.bytes, 'bytes'),
    };
  });
  return {
    modelId: requireString(input.modelId, 'modelId'),
    totalLayers,
    assignments,
  };
}

export function parseChatChunk(input: unknown): ChatChunk {
  if (!isRecord(input)) {
    throw new ProtocolError('chatChunk');
  }
  if (typeof input.final !== 'boolean') {
    throw new ProtocolError('final');
  }
  return {
    requestId: requireString(input.requestId, 'requestId'),
    deviceId: requireString(input.deviceId, 'deviceId'),
    token: requireString(input.token, 'token'),
    final: input.final,
  };
}

export function parseGenerationRequest(input: unknown): GenerationRequest {
  if (!isRecord(input)) {
    throw new ProtocolError('generationRequest');
  }
  return {
    requestId: requireString(input.requestId, 'requestId'),
    prompt: requireString(input.prompt, 'prompt'),
    provider: requireString(input.provider, 'provider'),
    size: requireMember(input.size, 'size', GENERATION_SIZES),
  };
}

export function parseGenerationStarted(input: unknown): GenerationStarted {
  if (!isRecord(input)) {
    throw new ProtocolError('generationStarted');
  }
  return {
    kind: 'started',
    requestId: requireString(input.requestId, 'requestId'),
    deviceId: requireString(input.deviceId, 'deviceId'),
    startedAt: requireIsoDate(input.startedAt, 'startedAt'),
  };
}

export function parseGenerationImage(input: unknown): GenerationImage {
  if (!isRecord(input)) {
    throw new ProtocolError('generationImage');
  }
  return {
    kind: 'image',
    requestId: requireString(input.requestId, 'requestId'),
    imageId: requireString(input.imageId, 'imageId'),
    mimeType: requireMember(input.mimeType, 'mimeType', GENERATION_MIME_TYPES),
    bytes: requireNonNegativeInteger(input.bytes, 'bytes'),
    base64: requireString(input.base64, 'base64'),
  };
}

export function parseGenerationFailed(input: unknown): GenerationFailed {
  if (!isRecord(input)) {
    throw new ProtocolError('generationFailed');
  }
  return {
    kind: 'failed',
    requestId: requireString(input.requestId, 'requestId'),
    deviceId: requireString(input.deviceId, 'deviceId'),
    code: requireString(input.code, 'code'),
    message: requireString(input.message, 'message'),
    failedAt: requireIsoDate(input.failedAt, 'failedAt'),
  };
}

export function parseGenerationEvent(input: unknown): GenerationEvent {
  if (!isRecord(input)) {
    throw new ProtocolError('generationEvent');
  }
  switch (input.kind) {
    case 'started':
      return parseGenerationStarted(input);
    case 'image':
      return parseGenerationImage(input);
    case 'failed':
      return parseGenerationFailed(input);
    default:
      throw new ProtocolError('kind');
  }
}
