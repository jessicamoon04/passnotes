export interface Result {
  at: string; sender: string; receiver: string; conditions: string;
  ok: boolean; note: string;
  seconds: number; secondsFromCamera: number;
  bytesPerCode: number; fps: number; rawBytes: number; packedBytes: number;
  codesNeeded: number; codesRead: number; codesMissed: number;
}

const KEY = 'passnotes-test-results';
export const TARGET_SECONDS = 15;

export function loadResults(): Result[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
export function saveResult(r: Result) { localStorage.setItem(KEY, JSON.stringify([...loadResults(), r])); }
export function clearResults() { localStorage.removeItem(KEY); }

export interface Summary { label: string; tries: number; passes: number; median: number | null; verdict: string }

/** Only tries with the same phones, conditions, notes and settings are compared. */
export function summarise(results: Result[]): Summary[] {
  const groups = new Map<string, Result[]>();
  for (const r of results) {
    const label = `${r.sender} → ${r.receiver} · ${r.conditions} · ${r.bytesPerCode} bytes at ${r.fps}/s · ${(r.rawBytes / 1000).toFixed(1)} KB notes`;
    groups.set(label, [...(groups.get(label) ?? []), r]);
  }
  return [...groups].map(([label, rs]) => {
    const passes = rs.filter((r) => r.ok && r.seconds < TARGET_SECONDS).length;
    const times = rs.filter((r) => r.ok).map((r) => r.seconds).sort((a, b) => a - b);
    const mid = times.length >> 1;
    const median = times.length ? (times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2) : null;
    const verdict = rs.length < 10 ? `${10 - rs.length} more to go` : passes / rs.length >= 0.9 ? 'Pass' : 'Not yet';
    return { label, tries: rs.length, passes, median, verdict };
  });
}

export function toCsv(results: Result[]): string {
  if (!results.length) return '';
  const keys = Object.keys(results[0]) as (keyof Result)[];
  const cell = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
  return [keys.join(','), ...results.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n');
}
