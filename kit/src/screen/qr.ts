// Turns a QR matrix into SVG path data. Pure: the `qrcode` package makes the matrix,
// this file only draws it. Spec: .kiro/specs/kit-screen/ (requirement 3.5; property 15).

export interface QrMatrix {
  /** Modules per side. */
  readonly size: number;
  /** True for a dark module. */
  get(row: number, col: number): boolean;
}

/** Light modules kept clear around the code, on every side. */
export const QR_QUIET = 2;

/** Side of the code in modules, quiet zone included. This is the SVG viewBox size. */
export function qrSpan(size: number, quiet: number = QR_QUIET): number {
  return size + 2 * quiet;
}

/**
 * One unit square per dark module, offset by the quiet zone. Dark runs in a row are
 * merged into one rectangle, which keeps the path short and avoids hairlines between
 * neighbours.
 */
export function qrPath(matrix: QrMatrix, quiet: number = QR_QUIET): string {
  let d = '';
  for (let row = 0; row < matrix.size; row++) {
    let col = 0;
    while (col < matrix.size) {
      if (!matrix.get(row, col)) {
        col++;
        continue;
      }
      const start = col;
      while (col < matrix.size && matrix.get(row, col)) col++;
      d += `M${start + quiet} ${row + quiet}h${col - start}v1h-${col - start}z`;
    }
  }
  return d;
}

/** Side of the largest square that fits inside a circle of this diameter. */
export function squareInCircle(diameter: number): number {
  return diameter / Math.SQRT2;
}

/** Wrap the row-major byte array the `qrcode` package returns. */
export function matrixFromBytes(size: number, data: ArrayLike<number>): QrMatrix {
  return { size, get: (row, col) => Boolean(data[row * size + col]) };
}
