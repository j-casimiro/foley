/** Key colours: a random one is picked for each new sound; right-click a key to change it. */
export const KEY_COLORS: readonly string[] = [
  '#ef4444', // red
  '#f97316', // orange
  '#f59e0b', // amber
  '#eab308', // yellow
  '#84cc16', // lime
  '#22c55e', // green
  '#14b8a6', // teal
  '#06b6d4', // cyan
  '#3b82f6', // blue
  '#6366f1', // indigo
  '#a855f7', // purple
  '#ec4899', // pink
];

export function randomColor(rand: () => number = Math.random): string {
  const i = Math.min(KEY_COLORS.length - 1, Math.max(0, Math.floor(rand() * KEY_COLORS.length)));
  return KEY_COLORS[i]!;
}

/** A valid "#rrggbb" (lower-cased), or null. */
export function parseColor(v: unknown): string | null {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
}
