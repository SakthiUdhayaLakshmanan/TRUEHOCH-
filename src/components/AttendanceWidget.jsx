import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../AppContext';
import { supabase, must, rpc } from '../lib/supabase';
import { fmtHours, fmtTime, hoursBetween, todayISO, TZ } from '../lib/util';
import { useLoad } from './ui';
import { Timer } from 'lucide-react';

export default function AttendanceWidget({ onChange, compact }) {
  const { me, toast } = useApp();
  const today = todayISO();
  const [now, setNow] = useState(new Date());
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const rec = useLoad(() => supabase.from('attendance').select('*').eq('employee_id', me.id).eq('work_date', today).maybeSingle().then(must), [me.id, today]);
  const a = rec.data;

  async function act(fn) {
    setBusy(true);
    try {
      await rpc(fn);
      toast(fn === 'check_in' ? 'Checked in' : 'Checked out');
      rec.reload(); onChange?.();
    } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  }

  const worked = a?.check_in ? hoursBetween(a.check_in, a.check_out || now.toISOString()) : null;
  const btn = !a?.check_in
    ? <button className="b-gr" disabled={busy || rec.loading} onClick={() => act('check_in')}>Check in</button>
    : <button className="b-pr" disabled={busy} onClick={() => act('check_out')}>{a.check_out ? 'Update check-out' : 'Check out'}</button>;
  if (compact) return (
    <div className="card sec att-mini">
      <div className="att-mini-t"><Timer size={16} className="i" /> <b>{now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: TZ })}</b> <Link to="/attendance" className="sm">My log →</Link></div>
      <div className="sm">In <b>{fmtTime(a?.check_in)}</b> · Out <b>{fmtTime(a?.check_out)}</b>{worked != null && <> · <b>{fmtHours(worked)}</b></>}</div>
      {btn}
    </div>
  );
  return (
    <div className="card sec">
      <div className="sec-h"><h3><Timer size={16} className="i" /> Attendance</h3><Link to="/attendance" className="sm">My log →</Link></div>
      <div className="clock">{now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: TZ })}</div>
      <div className="row sm" style={{ margin: '6px 0 12px' }}>
        <span>In: <b>{fmtTime(a?.check_in)}</b></span>
        <span>Out: <b>{fmtTime(a?.check_out)}</b></span>
        {worked != null && <span>Worked: <b>{fmtHours(worked)}</b></span>}
      </div>
      {!a?.check_in
        ? <button className="b-gr" disabled={busy || rec.loading} onClick={() => act('check_in')} style={{ width: '100%' }}>Check in</button>
        : <button className="b-pr" disabled={busy} onClick={() => act('check_out')} style={{ width: '100%' }}>{a.check_out ? 'Update check-out' : 'Check out'}</button>}
    </div>
  );
}
