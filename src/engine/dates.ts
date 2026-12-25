const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); };
export const diffDays = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 864e5);
/** "Today" for a user whose day ends some hours after midnight. */
export const today = (dayEndsAt = 0, now = new Date()) => isoDate(new Date(now.getTime() - dayEndsAt * 36e5));
export const longDate = (s: string) => parseDate(s).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = (s: string) => parseDate(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
