// Which pieces of road are needed, and which pool slot each one uses. Pure.
// The road is cut into chunks of CHUNK_LENGTH metres. A fixed pool of meshes is
// reused as the kart drives: chunk i always lives in slot i mod POOL.

export const CHUNK_LENGTH = 20;
/** Road is kept this far behind the player (the camera sits behind the kart). */
export const BEHIND = 30;
/** Road is built this far ahead. Fog has closed in before this. */
export const AHEAD = 300;
/** Enough slots for the whole visible range, whatever the distance. */
export const POOL = Math.ceil((BEHIND + AHEAD) / CHUNK_LENGTH) + 1;

export interface ChunkRange {
  first: number; // index of the first chunk needed
  count: number; // how many, never more than POOL
}

/** The chunks that cover [distance - BEHIND, distance + AHEAD]. */
export function visibleChunks(distance: number, out: ChunkRange = { first: 0, count: 0 }): ChunkRange {
  const d = Number.isFinite(distance) ? Math.max(-1e7, Math.min(1e7, distance)) : 0;
  const first = Math.floor((d - BEHIND) / CHUNK_LENGTH);
  const last = Math.floor((d + AHEAD) / CHUNK_LENGTH);
  out.first = first;
  out.count = Math.min(POOL, last - first + 1);
  return out;
}

/** The pool slot chunk `chunk` lives in. */
export function slotOf(chunk: number): number {
  const i = Number.isFinite(chunk) ? Math.trunc(chunk) : 0;
  return ((i % POOL) + POOL) % POOL;
}
