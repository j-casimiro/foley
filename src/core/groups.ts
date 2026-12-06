/** Exclusive groups: 0 = none, 1..MAX_GROUP. Starting a key stops the others in its group. */
export const MAX_GROUP = 8;

export function clampGroup(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.min(MAX_GROUP, Math.max(0, Math.round(v)));
}

/** Which currently playing slots must stop when `startId` starts: its own group, plus the group it autokills. */
export function groupStops(
  startId: string,
  slots: Readonly<Record<string, { group: number; kills?: number } | undefined>>,
  playing: Iterable<string>,
): string[] {
  const own = slots[startId]?.group ?? 0;
  const kills = slots[startId]?.kills ?? 0;
  if (own === 0 && kills === 0) return [];
  const out: string[] = [];
  for (const id of playing) {
    const g = slots[id]?.group ?? 0;
    if (id !== startId && g !== 0 && (g === own || g === kills)) out.push(id);
  }
  return out;
}
