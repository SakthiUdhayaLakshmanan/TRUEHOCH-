import { useApp } from '../AppContext';
import { supabase, must } from '../lib/supabase';
import { downloadExcel } from '../lib/excel';
import AttendanceWidget from '../components/AttendanceWidget';
import { Loading, useLoad, useMonth } from '../components/ui';
import { DAY_NAMES, addDays, dow, fmt, fmtHours, fmtTime, hoursBetween, monthLabel, num, todayISO, ymd } from '../lib/util';

/** Build day-by-day attendance status for one employee and month. */
export function attendanceDays({ y, m, records, leaves, holidays, weeklyOff, doj }) {
  const today = todayISO();
  const first = ymd(y, m, 1), last = ymd(y, m, new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
  const hmap = new Map(holidays.map(h => [h.date, h.name]));
  const rmap = new Map(records.map(r => [r.work_date, r]));
  const out = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const r = rmap.get(d), h = hmap.get(d), off = weeklyOff.includes(dow(d));
    const lv = leaves.find(l => l.from_date <= d && l.to_date >= d);
    let status = '', cls = '';
    if (r?.check_in) { status = lv?.half_day ? 'Present (half-day leave)' : 'Present'; cls = 'ok'; }
    else if (h) { status = 'Holiday · ' + h; cls = 'mu'; }
    else if (off) { status = 'Weekly off'; cls = 'mu'; }
    else if (lv) { status = lv.half_day ? 'Half-day leave' : 'On leave'; cls = 'mu'; }
    else if (d < today && (!doj || d >= doj)) { status = 'Absent / not marked'; cls = 'neg'; }
    out.push({ date: d, rec: r, status, cls, hours: r ? hoursBetween(r.check_in, r.check_out) : null });
  }
  return out;
}

export default function Attendance() {
  const { me, holidays, weeklyOff } = useApp();
  const [ym, nav] = useMonth();
  const from = ymd(ym.y, ym.m, 1), to = ymd(ym.y, ym.m, new Date(Date.UTC(ym.y, ym.m + 1, 0)).getUTCDate());
  const data = useLoad(async () => {
    const [records, leaves] = await Promise.all([
      supabase.from('attendance').select('*').eq('employee_id', me.id).gte('work_date', from).lte('work_date', to).then(must),
      supabase.from('leave_requests').select('from_date,to_date,half_day,status').eq('employee_id', me.id).eq('status', 'approved').lte('from_date', to).gte('to_date', from).then(must),
    ]);
    return { records, leaves };
  }, [me.id, from]);

  const days = data.data ? attendanceDays({ y: ym.y, m: ym.m, ...data.data, holidays, weeklyOff, doj: me.date_of_joining }) : [];
  const present = days.filter(d => d.rec?.check_in).length;
  const total = days.reduce((a, d) => a + (d.hours || 0), 0);

  function exportX() {
    downloadExcel(`Attendance-${me.full_name}-${from.slice(0, 7)}`, [{ name: 'Attendance', rows: days.map(d => ({ Date: fmt(d.date), Day: DAY_NAMES[dow(d.date)], 'Check in': fmtTime(d.rec?.check_in), 'Check out': fmtTime(d.rec?.check_out), Hours: d.hours ? num(d.hours) : '', Status: d.status })) }]);
  }

  return (
    <div className="two">
      <div className="card sec">
        <div className="sec-h">
          <div className="row"><button className="b-ln" onClick={() => nav(-1)}>‹</button><b>{monthLabel(ym.y, ym.m)}</b><button className="b-ln" onClick={() => nav(1)}>›</button></div>
          <button className="b-ln b-sm" onClick={exportX}>⬇ Excel</button>
        </div>
        {data.loading ? <Loading /> : (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Check in</th><th>Check out</th><th>Hours</th><th>Status</th></tr></thead>
            <tbody>{days.map(d => (
              <tr key={d.date} style={d.date === todayISO() ? { background: 'var(--hd)' } : null}>
                <td>{fmt(d.date)} <span className="sm">{DAY_NAMES[dow(d.date)].slice(0, 3)}</span></td>
                <td>{fmtTime(d.rec?.check_in)}</td><td>{fmtTime(d.rec?.check_out)}</td><td>{fmtHours(d.hours)}</td>
                <td className={d.cls} style={{ fontWeight: 400 }}>{d.status}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      <div>
        <AttendanceWidget onChange={data.reload} />
        <div className="card sec">
          <h3>{monthLabel(ym.y, ym.m)} summary</h3>
          <div className="kv"><span>Days present</span><b>{present}</b><span>Total hours</span><b>{fmtHours(total)}</b><span>Average / day</span><b>{present ? fmtHours(total / present) : '-'}</b></div>
        </div>
      </div>
    </div>
  );
}
