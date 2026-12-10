import { useState } from 'react';
import { useApp } from '../../AppContext';
import { supabase, must } from '../../lib/supabase';
import { fetchCalendar } from '../../lib/data';
import { Empty, Loading, Modal, Person, TypeTag, useLoad } from '../../components/ui';
import { DAY_NAMES, addDays, dow, fmtHours, fmtLong, fmtTime, hoursBetween, todayISO } from '../../lib/util';

const IST = '+05:30';
const toLocalTime = ts => (ts ? new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) : '');

export default function AttendanceAdmin() {
  const { activePeople, holidays, weeklyOff, typeById, toast } = useApp();
  const [day, setDay] = useState(todayISO());
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const data = useLoad(async () => {
    const [att, lv] = await Promise.all([
      supabase.from('attendance').select('*').eq('work_date', day).then(must),
      fetchCalendar(day, day),
    ]);
    return { att, lv: lv.filter(l => l.status === 'approved') };
  }, [day]);
  const hol = holidays.find(h => h.date === day);
  const off = weeklyOff.includes(dow(day));
  const list = activePeople.filter(p => !q || p.full_name.toLowerCase().includes(q.toLowerCase()));
  const att = Object.fromEntries((data.data?.att || []).map(a => [a.employee_id, a]));
  const lv = Object.fromEntries((data.data?.lv || []).map(l => [l.employee_id, l]));
  const present = list.filter(p => att[p.id]?.check_in).length;

  async function save(e) {
    e.preventDefault();
    const row = {
      employee_id: edit.p.id, work_date: day,
      check_in: edit.in ? new Date(`${day}T${edit.in}:00${IST}`).toISOString() : null,
      check_out: edit.out ? new Date(`${day}T${edit.out}:00${IST}`).toISOString() : null,
      note: edit.note || null,
    };
    if (row.check_in && row.check_out && row.check_out < row.check_in) return toast('Check-out must be after check-in', 'err');
    const { error } = await supabase.from('attendance').upsert(row, { onConflict: 'employee_id,work_date' });
    if (error) return toast(error.message, 'err');
    setEdit(null); data.reload(); toast('Attendance saved ✔');
  }

  return (
    <>
      <div className="card fb">
        <div className="grow0"><label>Date</label><div className="row" style={{ flexWrap: 'nowrap' }}>
          <button className="b-ln" onClick={() => setDay(addDays(day, -1))}>‹</button>
          <input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} style={{ width: 160 }} />
          <button className="b-ln" onClick={() => setDay(addDays(day, 1))}>›</button></div></div>
        <div><label>Employee</label><input placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="grow0 sm" style={{ paddingBottom: 10 }}>{fmtLong(day)} · {DAY_NAMES[dow(day)]} {hol ? `· 🎉 ${hol.name}` : off ? '· Weekly off' : ''}<br /><b>{present}</b> present of {list.length}</div>
      </div>
      <div className="card">
        {data.loading ? <Loading /> : (
          <div className="tw"><table>
            <thead><tr><th>Employee</th><th>Check in</th><th>Check out</th><th>Hours</th><th>Status</th><th>Note</th><th></th></tr></thead>
            <tbody>
              {list.map(p => {
                const a = att[p.id], l = lv[p.id];
                const status = a?.check_in ? 'Present' : l ? 'On leave' : hol || off ? '—' : day <= todayISO() ? 'Not marked' : '';
                return (
                  <tr key={p.id}>
                    <td><Person person={p} sub={p.department} /></td>
                    <td>{fmtTime(a?.check_in)}</td><td>{fmtTime(a?.check_out)}</td><td>{fmtHours(hoursBetween(a?.check_in, a?.check_out))}</td>
                    <td className={status === 'Present' ? 'ok' : status === 'Not marked' ? 'neg' : ''} style={{ fontWeight: 400 }}>{status} {l && <TypeTag type={typeById[l.leave_type_id]} />}</td>
                    <td className="sm">{a?.note}</td>
                    <td><button className="b-ln b-sm" onClick={() => setEdit({ p, in: toLocalTime(a?.check_in), out: toLocalTime(a?.check_out), note: a?.note || '' })}>Edit</button></td>
                  </tr>
                );
              })}
              {!list.length && <tr><td colSpan={7}><Empty>No employees</Empty></td></tr>}
            </tbody>
          </table></div>
        )}
      </div>
      <Modal open={!!edit} title={`Attendance · ${edit?.p.full_name} · ${fmtLong(day)}`} onClose={() => setEdit(null)}>
        {edit && (
          <form onSubmit={save}>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <div className="field" style={{ flex: 1 }}><label>Check in (IST)</label><input type="time" value={edit.in} onChange={e => setEdit({ ...edit, in: e.target.value })} /></div>
              <div className="field" style={{ flex: 1 }}><label>Check out (IST)</label><input type="time" value={edit.out} onChange={e => setEdit({ ...edit, out: e.target.value })} /></div>
            </div>
            <div className="field"><label>Note</label><input value={edit.note} onChange={e => setEdit({ ...edit, note: e.target.value })} placeholder="e.g. Forgot to check in" /></div>
            <div className="row"><button className="b-gr">Save</button><button type="button" className="b-ln" onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
