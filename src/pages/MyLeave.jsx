import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../AppContext';
import { rpc, notify, supabase, must } from '../lib/supabase';
import { fetchBalances, fetchMyRequests } from '../lib/data';
import { downloadExcel } from '../lib/excel';
import { BalanceCard, Chip, Empty, Loading, Modal, TypeTag, useLoad } from '../components/ui';
import { STATUS, currentFY, fmt, fmtLong, fyLabel, fyOptions, isPending, num, todayISO } from '../lib/util';
import { ApprovalTrail } from '../components/ApprovalTrail';

export default function MyLeave() {
  const { me, types, typeById, toast } = useApp();
  const [fy, setFy] = useState(currentFY());
  const [st, setSt] = useState('');
  const [tp, setTp] = useState('');
  const [open, setOpen] = useState(null);
  const bal = useLoad(() => fetchBalances(fy, me.id), [fy, me.id]);
  const reqs = useLoad(() => fetchMyRequests(me.id), [me.id]);
  const ledger = useLoad(() => supabase.from('leave_ledger').select('*').eq('employee_id', me.id).eq('fy', fy).order('created_at').then(must), [fy, me.id]);
  const today = todayISO();

  const list = (reqs.data || []).filter(r => r.fy === fy && (!st || r.status === st) && (!tp || r.leave_type_id === tp));

  async function cancel(r) {
    if (!confirm('Cancel this leave request?')) return;
    try { await rpc('cancel_leave', { p_id: r.id }); notify('leave', r.id); toast('Request cancelled'); setOpen(null); reqs.reload(); bal.reload(); }
    catch (e) { toast(e.message, 'err'); }
  }
  const canCancel = r => isPending(r.status) || (r.status === 'approved' && r.from_date > today);

  function exportX() {
    downloadExcel(`My-Leave-FY${fyLabel(fy)}`, [{
      name: 'Requests',
      rows: list.map(r => ({ Type: typeById[r.leave_type_id]?.name, From: fmt(r.from_date), To: fmt(r.to_date), Days: +r.days, 'Half day': r.half_day ? r.half_session : '', Reason: r.reason, Status: STATUS[r.status]?.label, 'Manager remarks': r.manager_remarks || '', 'HR remarks': r.hr_remarks || '', Applied: fmt(r.created_at) })),
    }]);
  }

  return (
    <>
      <div className="sec-h">
        <div className="row"><label style={{ margin: 0 }}>Financial year</label>
          <select value={fy} onChange={e => setFy(+e.target.value)} style={{ width: 'auto' }}>{fyOptions().map(y => <option key={y} value={y}>FY {fyLabel(y)}</option>)}</select></div>
        <Link to="/apply"><button className="b-gr">+ Apply Leave</button></Link>
      </div>
      {bal.loading ? <Loading /> : (
        <div className="cards">{types.map(t => <BalanceCard key={t.id} type={t} b={(bal.data || []).find(b => b.leave_type_id === t.id)} />)}</div>
      )}

      <div className="card sec">
        <div className="sec-h"><h3>Leave requests · FY {fyLabel(fy)}</h3><button className="b-ln b-sm" onClick={exportX}>⬇ Excel</button></div>
        <div className="fb">
          <div><label>Status</label><select value={st} onChange={e => setSt(e.target.value)}><option value="">All</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          <div><label>Leave type</label><select value={tp} onChange={e => setTp(e.target.value)}><option value="">All</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        </div>
        {reqs.loading ? <Loading /> : (
          <div className="tw"><table>
            <thead><tr><th>Type</th><th>From</th><th>To</th><th>Days</th><th>Reason</th><th>Status</th><th>Applied</th><th></th></tr></thead>
            <tbody>
              {list.map(r => (
                <tr key={r.id} className="click" onClick={() => setOpen(r)}>
                  <td><TypeTag type={typeById[r.leave_type_id]} /></td>
                  <td>{fmt(r.from_date)}</td><td>{fmt(r.to_date)}</td>
                  <td>{num(r.days)}{r.half_day && <span className="sm"> ({r.half_session} half)</span>}</td>
                  <td className="wrap">{r.reason}</td>
                  <td><Chip status={r.status} /></td>
                  <td className="sm">{fmt(r.created_at)}</td>
                  <td>{canCancel(r) && <button className="b-ln b-sm" onClick={e => { e.stopPropagation(); cancel(r); }}>Cancel</button>}</td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={8}><Empty>No leave requests</Empty></td></tr>}
            </tbody>
          </table></div>
        )}
        <div className="tfoot">{list.length} request(s) · {num(list.filter(r => r.status === 'approved').reduce((a, r) => a + +r.days, 0))} approved day(s)</div>
      </div>

      {(ledger.data || []).length > 0 && (
        <div className="card sec">
          <h3>Balance credits & adjustments · FY {fyLabel(fy)}</h3>
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Type</th><th>Kind</th><th>Days</th><th>Note</th></tr></thead>
            <tbody>{ledger.data.map(l => (
              <tr key={l.id}><td>{fmt(l.created_at)}</td><td><TypeTag type={typeById[l.leave_type_id]} /></td><td>{l.kind.replace('_', ' ')}</td>
                <td className={l.days < 0 ? 'neg' : 'ok'}>{l.days > 0 ? '+' : ''}{num(l.days)}</td><td className="wrap">{l.note}</td></tr>
            ))}</tbody>
          </table></div>
        </div>
      )}

      <Modal open={!!open} title="Leave request" onClose={() => setOpen(null)}>
        {open && (
          <>
            <div className="kv">
              <span>Type</span><span>{typeById[open.leave_type_id]?.name}</span>
              <span>Dates</span><span>{fmtLong(open.from_date)}{open.to_date !== open.from_date && ` – ${fmtLong(open.to_date)}`}</span>
              <span>Days</span><span>{num(open.days)}{open.half_day && ` (${open.half_session} half)`}</span>
              <span>Reason</span><span>{open.reason}</span>
              <span>Status</span><span><Chip status={open.status} /></span>
            </div>
            <ApprovalTrail r={open} />
            <div className="row" style={{ marginTop: 14 }}>
              {canCancel(open) && <button className="b-rd" onClick={() => cancel(open)}>Cancel request</button>}
              <button className="b-ln" onClick={() => setOpen(null)}>Close</button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
