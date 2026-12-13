import { describe, expect, it } from 'vitest';
import {
  filterEvents,
  formatDiagnostics,
  formatLogLine,
  formatTimestamp,
  type EventLogEntry,
} from './eventLog';

const entries: EventLogEntry[] = [
  { id: 1, at: 0, source: 'llama-server', level: 'INFO', detail: 'Chat completion · 42ms' },
  { id: 2, at: 0, source: 'rpc-cluster', level: 'SYNC', detail: 'Worker joined · phone-1' },
  { id: 3, at: 0, source: 'lan-listener', level: 'WARN', detail: 'Join rejected · HTTP 401' },
  { id: 4, at: 0, source: 'desktop-shell', level: 'INFO', detail: 'Role changed to MASTER' },
];

describe('filterEvents', () => {
  it('returns everything for all', () => {
    expect(filterEvents(entries, 'all')).toHaveLength(4);
  });

  it('keeps only engine sources for engine', () => {
    expect(filterEvents(entries, 'engine').map((e) => e.id)).toEqual([1]);
  });

  it('keeps only worker sources for workers', () => {
    expect(filterEvents(entries, 'workers').map((e) => e.id)).toEqual([2, 3]);
  });

  it('keeps only WARN/ERROR for warnings', () => {
    expect(filterEvents(entries, 'warnings').map((e) => e.id)).toEqual([3]);
  });
});

describe('formatting', () => {
  it('formats timestamps as HH:MM:SS.mmm', () => {
    const at = new Date(2026, 11, 13, 9, 24, 8, 112).getTime();
    expect(formatTimestamp(at)).toBe('09:24:08.112');
  });

  it('formats a diagnostics line with level, source and detail', () => {
    const line = formatLogLine(entries[0]!);
    expect(line).toContain('[INFO] llama-server — Chat completion');
    expect(formatDiagnostics(entries).split('\n')).toHaveLength(4);
  });
});
