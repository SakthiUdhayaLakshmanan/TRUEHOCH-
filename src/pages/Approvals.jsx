import { useState } from 'react';
import { useApp } from '../AppContext';
import { rpc, notify, supabase, must } from '../lib/supabase';
import { fetchBalances, fetchCalendar } from '../lib/data';
import { Chip, Empty, Loading, Modal, Person, TypeTag, useLoad } from '../components/ui';
import { ApprovalTrail } from '../components/ApprovalTrail';
import { DAY_NAMES, dow, fmt, fmtLong, num, todayISO, addDays } from '../lib/util';
import { AlertTriangle } from 'lucide-react';

export default function Approvals() {
  const { me, isHR, byId, typeById, toast } = useApp();
  const [tab, setTab] = useState('leave');
  const [sel, setSel] = useState(null); // {kind, r}
  const [q, setQ] = useState('');
  const [from, setFrom] = useState(addDays(todayISO(), -60));

  const pend = useLoad(async () => {
    const st = ['pending_manager', 'pending_hr'];
    const [leave, comp] = await Promise.all([
      supabase.from('leave_requests').select('*').in('status', st).neq('employee_id', me.id).order('from_date').then(must),
      supabase.from('comp_off_requests').select('*').in('status', st).neq('employee_id', me.id).order('work_date').then(must),
    ]);
    return { leave, comp };
  }, [me.id]);

  const done = useLoad(async () => {
    if (tab !== 'done') return [];
    let lq = supabase.from('leave_requests').select('*').in('status', ['approved', 'rejected', 'cancelled']).neq('employee_id', me.id).gte('to_date', from).order('from_date', { ascending: false }).limit(300);
    let cq = supabase.from('comp_off_requests').select('*').in('status', ['approved', 'rejected', 'cancelled']).neq('employee_id', me.id).gte('work_date', from).order('work_date', { ascending: false }).limit(300);
    const [l, c] = await Promise.all([lq.then(must), cq.then(must)]);
    return [...l.map(r => ({ kind: 'leave', r, d: r.from_date })), ...c.map(r => ({ kind: 'comp_off', r, d: r.work_date }))].sort((a, b) => (a.d < b.d ? 1 : -1));
  }, [tab, from, me.id]);

  // Can I act on it right now?
  const actionable = r => r.employee_id !== me.id && (isHR || (r.status === 'pending_manager' && byId[r.employee_id]?.manager_id === me.id));
  const match = r => !q || (byId[r.employee_id]?.full_name || '').toLowerCase().includes(q.toLowerCase());
  const leave = (pend.data?.leave || []).filter(match);
  const comp = (pend.data?.comp || []).filter(match);
  const nAct = [...(pend.data?.leave || []), ...(pend.data?.comp || [])].filter(actionable).length;

  const T = (k, l) => <button className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>;

  return (
    <>
      <div className="tabs">
        {T('leave', `Leave requests (${(pend.data?.leave || []).length})`)}
        {T('comp', `Comp-off requests (${(pend.data?.comp || []).length})`)}
        {T('done', 'Decided / history')}
      </div>
      {tab !== 'done' && nAct > 0 && <div className="alert info">{nAct} request(s) waiting for your action.</div>}
      <div className="card">
        <div className="fb">
          <div><label>Employee</label><input placeholder="Search name…" value={q} onChange={e => setQ(e.target.value)} /></div>
          {tab === 'done' && <div><label>Since</label><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>}
        </div>
        {pend.loading ? <Loading /> : tab === 'leave' ? (
          <div className="tw"><table>
            <thead><tr><th>Employee</th><th>Type</th><th>From</th><th>To</th><th>Days</th><th>Reason</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {leave.map(r => (
                <tr key={r.id}>
                  <td><Person person={byId[r.employee_id]} sub={byId[r.employee_id]?.department} /></td>
                  <td><TypeTag type={typeById[r.leave_type_id]} /></td>
                  <td>{fmt(r.from_date)}</td><td>{fmt(r.to_date)}</td>
                  <td>{num(r.days)}{r.half_day && <span className="sm"> ({r.half_session})</span>}</td>
                  <td className="wrap">{r.reason}</td>
                  <td><Chip status={r.status} /></td>
                  <td>{actionable(r) ? <button className="b-pr b-sm" onClick={() => setSel({ kind: 'leave', r })}>Review</button> : <button className="b-ln b-sm" onClick={() => setSel({ kind: 'leave', r })}>View</button>}</td>
                </tr>
              ))}
              {!leave.length && <tr><td colSpan={8}><Empty>No pending leave requests</Empty></td></tr>}
            </tbody>
          </table></div>
        ) : tab === 'comp' ? (
          <div className="tw"><table>
            <thead><tr><th>Employee</th><th>Worked on</th><th>Days</th><th>Reason</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {comp.map(r => (
                <tr key={r.id}>
                  <td><Person person={byId[r.employee_id]} sub={byId[r.employee_id]?.department} /></td>
                  <td>{fmt(r.work_date)} <span className="sm">{DAY_NAMES[dow(r.work_date)].slice(0, 3)}</span></td>
                  <td>{num(r.days)}</td><td className="wrap">{r.reason}</td><td><Chip status={r.status} /></td>
                  <td>{actionable(r) ? <button className="b-pr b-sm" onClick={() => setSel({ kind: 'comp_off', r })}>Review</button> : <button className="b-ln b-sm" onClick={() => setSel({ kind: 'comp_off', r })}>View</button>}</td>
                </tr>
              ))}
              {!comp.length && <tr><td colSpan={6}><Empty>No pending comp-off requests</Empty></td></tr>}
            </tbody>
          </table></div>
        ) : done.loading ? <Loading /> : (
          <div className="tw"><table>
            <thead><tr><th>Employee</th><th>Request</th><th>Dates</th><th>Days</th><th>Status</th><th>Decided by</th><th></th></tr></thead>
            <tbody>
              {(done.data || []).filter(x => match(x.r)).map(({ kind, r }) => (
                <tr key={kind + r.id}>
                  <td><Person person={byId[r.employee_id]} /></td>
                  <td>{kind === 'leave' ? <TypeTag type={typeById[r.leave_type_id]} /> : <span className="tag" style={{ '--c': '#7c3aed' }}>Comp-off</span>}</td>
                  <td>{kind === 'leave' ? `${fmt(r.from_date)}${r.to_date !== r.from_date ? ' – ' + fmt(r.to_date) : ''}` : fmt(r.work_date)}</td>
                  <td>{num(r.days)}</td>
                  <td><Chip status={r.status} /></td>
                  <td className="sm">{byId[r.hr_id]?.full_name || byId[r.manager_id]?.full_name || '-'}</td>
                  <td><button className="b-ln b-sm" onClick={() => setSel({ kind, r })}>View</button></td>
                </tr>
              ))}
              {!(done.data || []).length && <tr><td colSpan={7}><Empty>Nothing found</Empty></td></tr>}
            </tbody>
          </table></div>
        )}
      </div>
      {sel && <Review sel={sel} canAct={actionable(sel.r) && ['pending_manager', 'pending_hr'].includes(sel.r.status)}
        onClose={() => setSel(null)} onDone={() => { setSel(null); pend.reload(); done.reload(); }} toast={toast} />}
    </>
  );
}

function Review({ sel, canAct, onClose, onDone, toast }) {
  const { byId, typeById, isHR, me } = useApp();
  const { kind, r } = sel;
  const emp = byId[r.employee_id];
  const [rem, setRem] = useState('');
  const [busy, setBusy] = useState(false);
  const isLeave = kind === 'leave';
  const bal = useLoad(() => (isLeave ? fetchBalances(r.fy, r.employee_id) : null), [r.id]);
  const clash = useLoad(() => (isLeave ? fetchCalendar(r.from_date, r.to_date) : []), [r.id]);
  const b = (bal.data || []).find(x => x.leave_type_id === r.leave_type_id);
  const t = typeById[r.leave_type_id];
  const others = (clash.data || []).filter(c => c.employee_id !== r.employee_id && c.status === 'approved');
  const team = others.filter(c => byId[c.employee_id]?.manager_id && byId[c.employee_id]?.manager_id === emp?.manager_id);

  async function decide(approve) {
    if (!approve && !rem.trim() && !confirm('Reject without a remark?')) return;
    setBusy(true);
    try {
      const st = await rpc(isLeave ? 'decide_leave' : 'decide_comp_off', { p_id: r.id, p_approve: approve, p_remarks: rem });
      notify(kind, r.id);
      toast(st === 'pending_hr' ? 'Approved – forwarded to HR' : st === 'approved' ? 'Approved' : 'Rejected');
      onDone();
    } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  }
  async function revoke() {
    if (!confirm('Cancel this approved leave? The days will be returned to the employee’s balance.')) return;
    try { await rpc('cancel_leave', { p_id: r.id }); notify('leave', r.id); toast('Leave cancelled'); onDone(); }
    catch (e) { toast(e.message, 'err'); }
  }

  return (
    <Modal open title={`${isLeave ? 'Leave' : 'Comp-off'} request · ${emp?.full_name}`} onClose={onClose}>
      <div className="kv">
        <span>Employee</span><span>{emp?.full_name} {emp?.emp_code && <span className="sm">({emp.emp_code})</span>}<br /><span className="sm">{[emp?.designation, emp?.department].filter(Boolean).join(' · ')}</span></span>
        {isLeave ? <>
          <span>Leave type</span><span>{t?.name}</span>
          <span>Dates</span><span>{fmtLong(r.from_date)}{r.to_date !== r.from_date && ` – ${fmtLong(r.to_date)}`}</span>
          <span>Days</span><span><b>{num(r.days)}</b>{r.half_day && ` (${r.half_session} half)`}</span>
        </> : <>
          <span>Worked on</span><span>{fmtLong(r.work_date)} ({DAY_NAMES[dow(r.work_date)]})</span>
          <span>Days</span><span><b>{num(r.days)}</b></span>
        </>}
        <span>Reason</span><span>{r.reason}</span>
        <span>Status</span><span><Chip status={r.status} /></span>
        {isLeave && !t?.unlimited && <>
          <span>Balance</span>
          <span>{bal.loading ? '…' : b ? <><b className={b.balance < 0 ? 'neg' : ''}>{num(b.balance)}</b> <span className="sm">(incl. this request pending: {num(b.pending)})</span></> : '-'}</span>
        </>}
      </div>
      {isLeave && !clash.loading && others.length > 0 && (
        <div className="alert warn" style={{ marginTop: 12 }}>
          <AlertTriangle size={14} className="i" /> {others.length} other employee(s) on approved leave in this period{team.length ? ` (${team.length} from the same team)` : ''}:{' '}
          {others.map(c => byId[c.employee_id]?.full_name).join(', ')}
        </div>
      )}
      <ApprovalTrail r={r} />
      {canAct ? (
        <>
          <div className="field" style={{ marginTop: 12 }}><label>Remarks</label><textarea rows={2} value={rem} onChange={e => setRem(e.target.value)} placeholder="Optional for approval, recommended for rejection" /></div>
          {r.status === 'pending_manager' && emp?.manager_id !== me.id && isHR && <div className="sm" style={{ marginBottom: 8 }}>As HR you can decide directly; this skips the manager step.</div>}
          <div className="row">
            <button className="b-gr" disabled={busy} onClick={() => decide(true)}>Approve</button>
            <button className="b-rd" disabled={busy} onClick={() => decide(false)}>Reject</button>
            <button className="b-ln" onClick={onClose}>Cancel</button>
          </div>
        </>
      ) : (
        <div className="row" style={{ marginTop: 14 }}>
          {isHR && isLeave && r.status === 'approved' && <button className="b-rd" onClick={revoke}>Cancel this leave</button>}
          <button className="b-ln" onClick={onClose}>Close</button>
        </div>
      )}
    </Modal>
  );
}
