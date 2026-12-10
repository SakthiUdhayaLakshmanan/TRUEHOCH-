import { useState } from 'react';
import { useApp } from '../AppContext';
import { rpc, notify, supabase, must } from '../lib/supabase';
import { fetchBalances } from '../lib/data';
import { BalanceCard, Chip, Empty, Loading, Modal, useLoad } from '../components/ui';
import { ApprovalTrail } from '../components/ApprovalTrail';
import { DAY_NAMES, currentFY, dow, fmt, isPending, num, todayISO } from '../lib/util';

export default function CompOff() {
  const { me, types, holidays, weeklyOff, toast } = useApp();
  const co = types.find(t => t.is_comp_off);
  const today = todayISO();
  const [f, setF] = useState({ date: '', days: '1', reason: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const list = useLoad(() => supabase.from('comp_off_requests').select('*').eq('employee_id', me.id).order('work_date', { ascending: false }).then(must), [me.id]);
  const bal = useLoad(() => (co ? fetchBalances(currentFY(), me.id) : []), [me.id, co?.id]);

  const hol = holidays.find(h => h.date === f.date);
  const isOff = f.date && (weeklyOff.includes(dow(f.date)) || hol);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (!f.date) return setErr('Choose the date you worked');
    if (!isOff) return setErr('Comp-off can be requested only for a weekly off or holiday you worked on');
    if (!f.reason.trim()) return setErr('Please describe the work done');
    setBusy(true);
    try {
      const id = await rpc('request_comp_off', { p_date: f.date, p_days: +f.days, p_reason: f.reason.trim() });
      notify('comp_off', id);
      toast('Comp-off request submitted ✔');
      setF({ date: '', days: '1', reason: '' });
      list.reload();
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }
  async function cancel(r) {
    if (!confirm('Cancel this comp-off request?')) return;
    try { await rpc('cancel_comp_off', { p_id: r.id }); notify('comp_off', r.id); toast('Request cancelled'); setOpen(null); list.reload(); }
    catch (e) { toast(e.message, 'err'); }
  }

  if (!co) return <div className="card"><Empty>Comp-off is not enabled. HR needs to create a leave type marked “Comp-Off”.</Empty></div>;

  return (
    <div className="two">
      <div className="card sec">
        <h3>My comp-off requests</h3>
        {list.loading ? <Loading /> : (
          <div className="tw"><table>
            <thead><tr><th>Worked on</th><th>Days</th><th>Reason</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {(list.data || []).map(r => (
                <tr key={r.id} className="click" onClick={() => setOpen(r)}>
                  <td>{fmt(r.work_date)} <span className="sm">{DAY_NAMES[dow(r.work_date)].slice(0, 3)}</span></td>
                  <td>{num(r.days)}</td><td className="wrap">{r.reason}</td><td><Chip status={r.status} /></td>
                  <td>{isPending(r.status) && <button className="b-ln b-sm" onClick={e => { e.stopPropagation(); cancel(r); }}>Cancel</button>}</td>
                </tr>
              ))}
              {!(list.data || []).length && <tr><td colSpan={5}><Empty>No comp-off requests yet</Empty></td></tr>}
            </tbody>
          </table></div>
        )}
      </div>
      <div>
        {!bal.loading && <div className="sec"><BalanceCard type={co} b={(bal.data || []).find(b => b.leave_type_id === co.id)} /></div>}
        <form className="card sec" onSubmit={submit}>
          <h3>Request comp-off</h3>
          <p className="sm">Worked on a weekly off or a holiday? Request comp-off. Once approved by your manager and HR, it is added to your {co.name} balance, which you can use via Apply Leave.</p>
          {err && <div className="alert err">{err}</div>}
          <div className="field"><label>Date worked</label><input type="date" max={today} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} />
            {f.date && <div className="sm" style={{ color: isOff ? 'var(--gr)' : 'var(--rd)' }}>{hol ? `Holiday: ${hol.name}` : isOff ? DAY_NAMES[dow(f.date)] + ' (weekly off)' : `${DAY_NAMES[dow(f.date)]} is a working day`}</div>}</div>
          <div className="field"><label>Days</label>
            <select value={f.days} onChange={e => setF({ ...f, days: e.target.value })}><option value="1">Full day (1)</option><option value="0.5">Half day (0.5)</option></select></div>
          <div className="field"><label>Work done / reason</label><textarea rows={3} value={f.reason} maxLength={500} onChange={e => setF({ ...f, reason: e.target.value })} /></div>
          <button className="b-gr" style={{ width: '100%' }} disabled={busy}>{busy ? 'Submitting…' : 'Submit request'}</button>
        </form>
      </div>

      <Modal open={!!open} title="Comp-off request" onClose={() => setOpen(null)}>
        {open && (
          <>
            <div className="kv">
              <span>Worked on</span><span>{fmt(open.work_date)} ({DAY_NAMES[dow(open.work_date)]})</span>
              <span>Days</span><span>{num(open.days)}</span>
              <span>Reason</span><span>{open.reason}</span>
              <span>Status</span><span><Chip status={open.status} /></span>
            </div>
            <ApprovalTrail r={open} />
            <div className="row" style={{ marginTop: 14 }}>
              {isPending(open.status) && <button className="b-rd" onClick={() => cancel(open)}>Cancel request</button>}
              <button className="b-ln" onClick={() => setOpen(null)}>Close</button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
