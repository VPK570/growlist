const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); };
/** The same date next month, or that month's last day when it is shorter. */
export const addMonth = (s: string) => { const d = parseDate(s), last = new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate(); return isoDate(new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), last))); };
export const diffDays = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 864e5);
/** Today's date on this device's own clock. A day runs from midnight to midnight. */
export const today = (now = new Date()) => isoDate(now);
export const longDate = (s: string) => parseDate(s).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = (s: string) => parseDate(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
