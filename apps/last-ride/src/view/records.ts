// Best time and best score. Pure: app.ts does the localStorage reads and writes.

export const RECORDS_KEY = 'planchette.last-ride.records';

export interface Records {
  bestTime: number | null; // seconds, lower is better; null until a race is finished
  bestScore: number; // whole points, higher is better
}

export const NO_RECORDS: Records = { bestTime: null, bestScore: 0 };

function goodTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function goodScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Read stored records. Never throws: anything unreadable gives empty records. */
export function parseRecords(raw: string | null): Records {
  if (raw === null) return NO_RECORDS;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return NO_RECORDS;
    const fields = data as { bestTime?: unknown; bestScore?: unknown };
    return {
      bestTime: goodTime(fields.bestTime) ? fields.bestTime : null,
      bestScore: goodScore(fields.bestScore) ? Math.floor(fields.bestScore) : 0,
    };
  } catch {
    return NO_RECORDS;
  }
}

export function serialiseRecords(records: Records): string {
  return JSON.stringify({ bestTime: records.bestTime, bestScore: records.bestScore });
}

/** Records after finishing a race in `time` seconds. The best time never goes up. */
export function withFinish(records: Records, time: number): Records {
  if (!goodTime(time)) return records;
  if (records.bestTime !== null && records.bestTime <= time) return records;
  return { ...records, bestTime: time };
}

/** Records after a run that scored `score`. The best score never goes down. */
export function withScore(records: Records, score: number): Records {
  if (!goodScore(score)) return records;
  const whole = Math.floor(score);
  return whole > records.bestScore ? { ...records, bestScore: whole } : records;
}
