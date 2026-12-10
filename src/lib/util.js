// Date helpers work on ISO strings "YYYY-MM-DD" in UTC to avoid timezone drift.
export const TZ = 'Asia/Kolkata';

export const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
export const toDate = s => new Date(s + 'T00:00:00Z');
export const iso = d => d.toISOString().slice(0, 10);
export const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const dow = s => toDate(s).getUTCDay();
export const pad = n => String(n).padStart(2, '0');
export const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`; // m is 0-based

export const fmt = s => (s ? s.slice(0, 10).split('-').reverse().join('/') : '-');
export const fmtLong = s => (s ? toDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-');
export const fmtDay = s => toDate(s).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
export const fmtTime = ts => (ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '-');
export const monthLabel = (y, m) => new Date(Date.UTC(y, m, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// Financial year: April → March. FY 2026 = Apr 2026 – Mar 2027
export const fyOf = s => { const y = +s.slice(0, 4), m = +s.slice(5, 7); return m >= 4 ? y : y - 1; };
export const fyLabel = y => `${y}-${String(y + 1).slice(2)}`;
export const fyRange = y => [`${y}-04-01`, `${y + 1}-03-31`];
export const currentFY = () => fyOf(todayISO());
export const fyOptions = () => { const c = currentFY(); return [c + 1, c, c - 1, c - 2, c - 3]; };

export const WEEKLY_OFF_DEFAULT = [0, 6];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Preview of leave days (server does the authoritative count). */
export function countLeave(from, to, holidays, weeklyOff = WEEKLY_OFF_DEFAULT, half = false) {
  const hmap = new Map(holidays.map(h => [h.date, h.name]));
  let days = 0; const skip = [];
  if (!from || !to || to < from) return { days: 0, skip, cal: 0 };
  let cal = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    cal++;
    if (weeklyOff.includes(dow(d))) skip.push([d, DAY_NAMES[dow(d)]]);
    else if (hmap.has(d)) skip.push([d, hmap.get(d)]);
    else days++;
    if (cal > 400) break;
  }
  if (half && from === to && days === 1) days = 0.5;
  return { days, skip, cal };
}

export const STATUS = {
  pending_manager: { label: 'Pending (Manager)', cls: 'Pending' },
  pending_hr: { label: 'Pending (HR)', cls: 'Forwarded' },
  approved: { label: 'Approved', cls: 'Approved' },
  rejected: { label: 'Rejected', cls: 'Rejected' },
  cancelled: { label: 'Cancelled', cls: 'Cancelled' },
};
export const isPending = s => s === 'pending_manager' || s === 'pending_hr';

export const num = v => { const n = Number(v); return Number.isInteger(n) ? n : Math.round(n * 10) / 10; };
export const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
export const hoursBetween = (a, b) => (a && b ? (new Date(b) - new Date(a)) / 36e5 : null);
export const fmtHours = h => (h == null ? '-' : `${Math.floor(h)}h ${pad(Math.round((h % 1) * 60))}m`);
