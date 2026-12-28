/** Shows an amount in its own currency; whole amounts drop the decimals. */
function currency(value: number, code: string): string {
  try {
    const whole = Number.isInteger(value);
    return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', ...(whole ? { maximumFractionDigits: 0 } : {}) }).format(value);
  } catch {
    return `${code} ${value.toLocaleString('en')}`;
  }
}

export const micros = (m: number, code: string) => currency(m / 1_000_000, code);

/** Payments are stored in the currency's smallest unit, which is not always a hundredth. */
export function minor(m: number, code: string): string {
  let digits = 2;
  try {
    digits = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    // An unknown code keeps two decimals.
  }
  return currency(m / 10 ** digits, code);
}

/** "2500.50" for an input field. */
export const plainAmount = (m: number) => String(m / 1_000_000);

export const number = (n: number) => n.toLocaleString('en');

export const date = (s: string) => new Date(s.length === 10 ? `${s}T12:00:00Z` : s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const dateTime = (s: string) => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** "in_review" reads as "In review". */
export const words = (s: string) => {
  const t = s.replace(/[_.]/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const daysFromNow = (n: number, now = new Date()) => isoDay(new Date(now.getTime() + n * 86_400_000));

export const percentChange = (from: number, to: number) => (from > 0 ? Math.round(((to - from) / from) * 100) : null);

/** The first date the App Store accepts for a price change: Apple's day turns at 15:00 UTC. Mirrors the server's rule. */
export const firstAppStoreDate = (now = new Date()) => daysFromNow(1, new Date(now.getTime() + 9 * 3_600_000));

export const STORE_NAMES = { app_store: 'App Store', play_store: 'Google Play', test_store: 'Test Store' } as const;
export const storeName = (s: string | null) => (s ? (STORE_NAMES[s.toLowerCase() as keyof typeof STORE_NAMES] ?? words(s.toLowerCase())) : 'Unknown store');

const INTERVALS: Record<string, string> = { none: 'free', week: '7 days', month: '1 month', quarter: '3 months', year: '1 year' };
export const interval = (s: string) => INTERVALS[s] ?? words(s);

export const time = (s: string) => new Date(s).toLocaleTimeString('en-GB');

/** "3 of 4" as "75%". A share that is not nothing never reads as 0%, and one that is not all never reads as 100%. */
export function percent(part: number, whole: number): string {
  if (whole <= 0) return '';
  const p = Math.round((part / whole) * 100);
  return `${part > 0 && part < whole ? Math.min(99, Math.max(1, p)) : p}%`;
}

/** "5 min ago". */
export function ago(s: string, now = Date.now()): string {
  const sec = Math.max(0, Math.round((now - Date.parse(s)) / 1000));
  if (sec < 60) return `${sec} sec ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  if (sec < 86_400) return `${Math.floor(sec / 3600)} h ago`;
  const days = Math.floor(sec / 86_400);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}
