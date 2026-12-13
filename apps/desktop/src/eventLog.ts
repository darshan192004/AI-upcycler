/**
 * In-memory activity log for the desktop shell (Activity Logs screen).
 * Entries are appended by app wiring (role changes, listener state, joins,
 * chat/image completions) — never from token-bearing payloads. Pure helpers
 * (filter/format) live here so they run under the root Vitest suite.
 */

export type LogLevel = 'INFO' | 'SYNC' | 'WARN' | 'ERROR';

export type LogFilter = 'all' | 'engine' | 'workers' | 'warnings';

export interface EventLogEntry {
  id: number;
  at: number;
  source: string;
  level: LogLevel;
  detail: string;
}

const ENGINE_SOURCES: ReadonlySet<string> = new Set([
  'llama-server',
  'image-server',
  'device-metrics',
]);

const WORKER_SOURCES: ReadonlySet<string> = new Set([
  'rpc-cluster',
  'lan-listener',
  'pairing',
]);

export function filterEvents(events: readonly EventLogEntry[], filter: LogFilter): EventLogEntry[] {
  switch (filter) {
    case 'engine':
      return events.filter((entry) => ENGINE_SOURCES.has(entry.source));
    case 'workers':
      return events.filter((entry) => WORKER_SOURCES.has(entry.source));
    case 'warnings':
      return events.filter((entry) => entry.level === 'WARN' || entry.level === 'ERROR');
    default:
      return [...events];
  }
}

export function formatTimestamp(at: number): string {
  const date = new Date(at);
  const pad = (value: number, length: number): string => String(value).padStart(length, '0');
  return `${pad(date.getHours(), 2)}:${pad(date.getMinutes(), 2)}:${pad(date.getSeconds(), 2)}.${pad(date.getMilliseconds(), 3)}`;
}

export function formatLevel(level: LogLevel): string {
  return level;
}

export function formatLogLine(entry: EventLogEntry): string {
  return `${formatTimestamp(entry.at)} [${entry.level}] ${entry.source} — ${entry.detail}`;
}

export function formatDiagnostics(events: readonly EventLogEntry[]): string {
  return events.map((entry) => formatLogLine(entry)).join('\n');
}
