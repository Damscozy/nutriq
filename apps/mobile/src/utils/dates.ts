/** Parses YYYY-MM-DD as a local calendar date. */
export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function addDaysISO(s: string, n: number): string {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function shortDay(s: string): { weekday: string; day: string } {
  const d = parseISODate(s);
  return { weekday: d.toLocaleDateString(undefined, { weekday: 'short' }), day: String(d.getDate()) };
}

export function longDate(s: string): string {
  return parseISODate(s).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Next Monday on or after the date (for "start next week"). */
export function nextMonday(fromISO: string): string {
  const d = parseISODate(fromISO);
  const delta = (8 - d.getDay()) % 7 || 7;
  return addDaysISO(fromISO, delta);
}
