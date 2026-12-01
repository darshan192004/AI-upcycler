import { describe, expect, it } from 'vitest';
import { buildQrMatrix } from './qrMatrix';

const SYNTHETIC_PAYLOAD = JSON.stringify({
  schema: 1,
  endpoint: 'http://192.168.1.24:1420',
});

describe('buildQrMatrix', () => {
  it('returns a square matrix whose row count matches its size', () => {
    const matrix = buildQrMatrix(SYNTHETIC_PAYLOAD);

    expect(matrix.size).toBeGreaterThanOrEqual(21);
    expect(matrix.rows).toHaveLength(matrix.size);
    expect(matrix.rows.every((row) => row.length === matrix.size)).toBe(true);
  });

  it('renders the three QR finder patterns', () => {
    const { size, rows } = buildQrMatrix(SYNTHETIC_PAYLOAD);
    const dark = (row: number, col: number): boolean => rows[row]?.[col] === true;

    expect(dark(0, 0)).toBe(true);
    expect(dark(1, 1)).toBe(false);
    expect(dark(3, 3)).toBe(true);

    expect(dark(0, size - 1)).toBe(true);
    expect(dark(1, size - 2)).toBe(false);
    expect(dark(3, size - 4)).toBe(true);

    expect(dark(size - 1, 0)).toBe(true);
    expect(dark(size - 2, 1)).toBe(false);
    expect(dark(size - 4, 3)).toBe(true);
  });

  it('is deterministic for the same payload', () => {
    expect(buildQrMatrix(SYNTHETIC_PAYLOAD)).toEqual(buildQrMatrix(SYNTHETIC_PAYLOAD));
  });

  it('encodes different payloads differently', () => {
    const first = buildQrMatrix(SYNTHETIC_PAYLOAD);
    const second = buildQrMatrix(`${SYNTHETIC_PAYLOAD}-different`);

    expect(second.rows).not.toEqual(first.rows);
  });
});
