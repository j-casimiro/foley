/** Exclusive groups: 0 = none, 1..MAX_GROUP. Starting a key stops the others in its group. */
export const MAX_GROUP = 8;

export function clampGroup(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.min(MAX_GROUP, Math.max(0, Math.round(v)));
}

/** Which currently playing slots must stop when `startId` starts. */
export function groupStops(
  startId: string,
  slots: Readonly<Record<string, { group: number } | undefined>>,
  playing: Iterable<string>,
): string[] {
  const group = slots[startId]?.group ?? 0;
  if (group === 0) return [];
  const out: string[] = [];
  for (const id of playing) {
    if (id !== startId && slots[id]?.group === group) out.push(id);
  }
  return out;
}
