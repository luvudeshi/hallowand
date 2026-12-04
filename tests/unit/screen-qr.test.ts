import { describe, expect, it } from 'vitest';
import { pairUrl } from '../../kit/src/room';
import { QR_QUIET, matrixFromBytes, qrPath, qrSpan, squareInCircle, type QrMatrix } from '../../kit/src/screen/qr';

function fromRows(rows: string[]): QrMatrix {
  return { size: rows.length, get: (row, col) => rows[row]?.[col] === '#' };
}

describe('qr drawing', () => {
  it('draws one rectangle per run of dark modules, moved in by the quiet zone', () => {
    const matrix = fromRows(['##.', '...', '#.#']);
    expect(qrPath(matrix, 2)).toBe('M2 2h2v1h-2zM2 4h1v1h-1zM4 4h1v1h-1z');
    expect(qrPath(matrix, 0)).toBe('M0 0h2v1h-2zM0 2h1v1h-1zM2 2h1v1h-1z');
  });

  it('gives an empty path for a matrix with no dark module', () => {
    expect(qrPath(fromRows(['..', '..']))).toBe('');
    expect(qrPath({ size: 0, get: () => true })).toBe('');
  });

  it('sizes the view box as the code plus the quiet zone on both sides', () => {
    expect(QR_QUIET).toBe(2);
    expect(qrSpan(25)).toBe(29);
    expect(qrSpan(21, 4)).toBe(29);
  });

  it('fits a square inside the round window', () => {
    const side = squareInCircle(236);
    expect(side).toBeCloseTo(166.877, 3);
    // The corners of the square lie on the circle, not outside it.
    expect(Math.hypot(side / 2, side / 2)).toBeCloseTo(118, 9);
  });

  it('reads the row-major bytes the qrcode package returns', () => {
    const matrix = matrixFromBytes(2, Uint8Array.from([1, 0, 0, 1]));
    expect([matrix.get(0, 0), matrix.get(0, 1), matrix.get(1, 0), matrix.get(1, 1)]).toEqual([true, false, false, true]);
    expect(matrix.get(5, 5)).toBe(false);
  });

  it('draws a real pair URL: three finder patterns, and as many unit squares as dark modules', async () => {
    const mod = await import('qrcode');
    const create = mod.create ?? mod.default?.create;
    const code = create(pairUrl('https://planchette.example', 'A7KGZ'), { errorCorrectionLevel: 'M' });
    const size = code.modules.size;
    const matrix = matrixFromBytes(size, code.modules.data);

    // A finder pattern is a dark 7 x 7 ring: its top edge is seven dark modules in a row.
    const path = qrPath(matrix);
    expect(path.startsWith(`M${QR_QUIET} ${QR_QUIET}h7v1h-7z`)).toBe(true);
    expect(path).toContain(`M${QR_QUIET + size - 7} ${QR_QUIET}h7v1h-7z`);
    expect(path).toContain(`M${QR_QUIET} ${QR_QUIET + size - 7}h7v1h-7z`);

    let dark = 0;
    for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) if (matrix.get(row, col)) dark++;
    const area = [...path.matchAll(/h(\d+)v1/g)].reduce((sum, match) => sum + Number(match[1]), 0);
    expect(area).toBe(dark);
    // The whole pair URL fits a small code, so the modules stay large in the window.
    expect(size).toBeLessThanOrEqual(33);
  });
});
