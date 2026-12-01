import QRCode from 'qrcode';

export interface QrMatrix {
  size: number;
  rows: boolean[][];
}

/**
 * Encodes the master's one-time pairing payload as a module matrix. This uses
 * only the dependency's pure-JS core: no canvas, fs, or native module, so the
 * same matrix is produced in tests and on both apps.
 */
export function buildQrMatrix(value: string): QrMatrix {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const rows: boolean[][] = [];
  for (let row = 0; row < modules.size; row += 1) {
    const values: boolean[] = [];
    for (let col = 0; col < modules.size; col += 1) {
      values.push(modules.get(row, col) === 1);
    }
    rows.push(values);
  }
  return { size: modules.size, rows };
}
