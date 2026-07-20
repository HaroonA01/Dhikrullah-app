import timingsJson from '@/assets/audioTimings.json';

// Timings per recitation, keyed by audioFilename. Generated offline by
// scripts/build_audio_timings.py (MMS forced alignment on the real audio, then
// grouped a few words at a time — a group never spans a gap/pause).
//   ar/tr: [startMs, endMs, wordCount] per group of Arabic words / translit tokens
type Group = [number, number, number];
interface Entry {
  ar: Group[];
  tr: Group[];
}

const MAP = timingsJson as unknown as Record<string, Entry>;

export type WordKind = 'ar' | 'tr';

export interface WordRange {
  /** first word-token index of the active group (inclusive). */
  start: number;
  /** one past the last word-token index (exclusive). */
  end: number;
}

// End time (ms) of the last group — the recitation's timeline length, used to
// set the constant baseline scroll rate. Falls back to the Arabic timeline.
export function timelineEnd(audioKey: string | null | undefined, kind: WordKind = 'ar'): number {
  const g = audioKey ? MAP[audioKey]?.[kind] : undefined;
  return g && g.length ? g[g.length - 1][1] : 0;
}

// How far through the text the recitation has reached, as a 0..1 fraction of
// word tokens. Tracks the highlight (not the clock) so it advances with the
// words — but interpolates smoothly between one group's centre and the next's
// over the real time between them, so a held note scrolls slowly and quick
// words scroll quickly, with no stepping. Returns -1 if no timing.
export function playbackFraction(
  audioKey: string | null | undefined,
  kind: WordKind,
  positionMs: number,
): number {
  const g = audioKey ? MAP[audioKey]?.[kind] : undefined;
  if (!g || g.length === 0) return -1;
  let total = 0;
  for (const grp of g) total += grp[2];
  if (total === 0) return 0;
  let idx = -1;
  for (let i = 0; i < g.length; i++) {
    if (g[i][0] <= positionMs) idx = i;
    else break;
  }
  if (idx < 0) return 0;
  let before = 0;
  for (let j = 0; j < idx; j++) before += g[j][2];
  const midThis = before + g[idx][2] / 2; // token-space centre of this group
  const tStart = g[idx][0];
  if (idx + 1 < g.length) {
    const tNext = g[idx + 1][0];
    const midNext = before + g[idx][2] + g[idx + 1][2] / 2;
    const lt = tNext > tStart ? Math.min(1, Math.max(0, (positionMs - tStart) / (tNext - tStart))) : 0;
    return (midThis + (midNext - midThis) * lt) / total;
  }
  // last group: ease from its centre to the end over its span
  const tEnd = g[idx][1];
  const lt = tEnd > tStart ? Math.min(1, Math.max(0, (positionMs - tStart) / (tEnd - tStart))) : 0;
  return (midThis + (total - midThis) * lt) / total;
}

// Word-token range of the group being recited at `positionMs`, or null. Stays
// lit from a group's start until the next begins; clears once past the last.
export function activeGroup(
  audioKey: string | null | undefined,
  kind: WordKind,
  positionMs: number,
): WordRange | null {
  const g = audioKey ? MAP[audioKey]?.[kind] : undefined;
  if (!g || g.length === 0) return null;
  let idx = -1;
  for (let i = 0; i < g.length; i++) {
    if (g[i][0] <= positionMs) idx = i;
    else break;
  }
  if (idx < 0) return null;
  if (idx === g.length - 1 && positionMs > g[idx][1] + 400) return null;
  let start = 0;
  for (let j = 0; j < idx; j++) start += g[j][2];
  return { start, end: start + g[idx][2] };
}
