import { supabase, must, rpc } from './supabase';
import { addDays, dow, isPending } from './util';

export const fetchBalances = (fy, employeeId = null) =>
  rpc('leave_balances', { p_fy: fy, p_employee: employeeId }).then(rows =>
    rows.map(r => ({ ...r, entitled: +r.entitled, ledger: +r.ledger, used: +r.used, pending: +r.pending, balance: +r.balance })));

/** rows -> { [employee_id]: { [leave_type_id]: row } } */
export const balanceMap = rows => {
  const m = {};
  for (const r of rows) (m[r.employee_id] ||= {})[r.leave_type_id] = r;
  return m;
};

export const fetchCalendar = (from, to) => rpc('leave_calendar', { p_from: from, p_to: to });

export const fetchMyRequests = uid =>
  supabase.from('leave_requests').select('*').eq('employee_id', uid).order('from_date', { ascending: false }).then(must);

/** For a calendar date, find the leave entries covering it. */
export const coveringOn = (list, day) => list.filter(r => r.from_date <= day && r.to_date >= day);

/** Approved/pending flag for a date from a list of requests (own calendar). */
export function dayLeaveClass(list, day) {
  const r = list.find(x => x.from_date <= day && x.to_date >= day && (x.status === 'approved' || isPending(x.status)));
  if (!r) return null;
  return { r, cls: r.status === 'approved' ? 'lv-approved' : 'lv-pending' };
}

/** Split a request's working days across months: { 'YYYY-MM': days } */
export function splitByMonth(r, holidaySet, weeklyOff) {
  const out = {};
  if (r.half_day) { out[r.from_date.slice(0, 7)] = 0.5; return out; }
  for (let d = r.from_date; d <= r.to_date; d = addDays(d, 1)) {
    if (weeklyOff.includes(dow(d)) || holidaySet.has(d)) continue;
    const k = d.slice(0, 7);
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}
