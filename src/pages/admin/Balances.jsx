import { useState } from 'react';
import { useApp } from '../../AppContext';
import { rpc, supabase, must } from '../../lib/supabase';
import { balanceMap, fetchBalances } from '../../lib/data';
import { downloadExcel } from '../../lib/excel';
import { Empty, Loading, Modal, Person, TypeTag, useLoad } from '../../components/ui';
import { currentFY, fmt, fyLabel, fyOptions, num } from '../../lib/util';

export default function Balances() {
  const { activePeople, types, typeById, byId, toast } = useApp();
  const [fy, setFy] = useState(currentFY());
  const [q, setQ] = useState('');
  const [adj, setAdj] = useState(null);
  const [hist, setHist] = useState(null);
  const bal = useLoad(() => fetchBalances(fy).then(balanceMap), [fy]);
  const closures = useLoad(() => supabase.from('fy_closures').select('*').then(must), []);
  const m = bal.data || {};
  const list = activePeople.filter(p => !q || p.full_name.toLowerCase().includes(q.toLowerCase()));
  const closed = (closures.data || []).find(c => c.fy === fy);
  const cfTypes = types.filter(t => t.carry_forward && !t.unlimited);

  async function closeYear() {
    const preview = activePeople.reduce((n, p) => n + cfTypes.filter(t => (m[p.id]?.[t.id]?.balance || 0) > 0).length, 0);
    if (!confirm(`Run year-end for FY ${fyLabel(fy)}?\n\nUnused balance of ${cfTypes.map(t => t.code).join(', ') || '(no carry-forward types)'} will be carried into FY ${fyLabel(fy + 1)} (capped at each type's maximum). About ${preview} balance(s) will be carried.\nOther leave types lapse automatically.\n\nYou can safely run this again – it replaces the previous carry-forward.`)) return;
    try { const n = await rpc('close_fy', { p_fy: fy }); toast(`Year-end done: ${n} balance(s) carried forward to FY ${fyLabel(fy + 1)} ✔`); closures.reload(); bal.reload(); }
    catch (e) { toast(e.message, 'err'); }
  }

  function exportX() {
    downloadExcel(`Balances-FY${fyLabel(fy)}`, [{ name: 'Balances', rows: list.map(p => {
      const o = { 'Emp code': p.emp_code || '', Employee: p.full_name };
      for (const t of types) { const b = m[p.id]?.[t.id] || {}; o[`${t.code} quota`] = num(b.entitled || 0); o[`${t.code} added`] = num(b.ledger || 0); o[`${t.code} used`] = num(b.used || 0); o[`${t.code} balance`] = num(b.balance || 0); }
      return o;
    }) }]);
  }

  return (
    <>
      <div className="card fb">
        <div className="grow0"><label>Financial year</label><select value={fy} onChange={e => setFy(+e.target.value)}>{fyOptions().map(y => <option key={y} value={y}>FY {fyLabel(y)}</option>)}</select></div>
        <div><label>Employee</label><input placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="grow0 row"><button className="b-gr" onClick={() => setAdj({ employee_id: '', leave_type_id: '', days: '', kind: 'adjustment', note: '' })}>± Adjust balance</button><button className="b-ln" onClick={exportX}>⬇ Excel</button></div>
      </div>

      <div className="card sec">
        <p className="sm" style={{ marginTop: 0 }}>Balance = quota credited (as of today) + opening / carry-forward / comp-off / adjustments − approved leave. Click a number to see its history.</p>
        {bal.loading ? <Loading /> : (
          <div className="tw"><table>
            <thead><tr><th>Employee</th>{types.map(t => <th key={t.id} className="num" title={t.name}>{t.code}</th>)}<th></th></tr></thead>
            <tbody>
              {list.map(p => (
                <tr key={p.id}><td><Person person={p} sub={p.emp_code} /></td>
                  {types.map(t => { const b = m[p.id]?.[t.id]; return (
                    <td key={t.id} className="num"><button className="b-link" style={{ color: b?.balance < 0 ? 'var(--rd)' : 'var(--tx)' }} onClick={() => setHist({ p, t, b })}>{t.unlimited ? `${num(b?.used || 0)} used` : num(b?.balance || 0)}</button></td>
                  ); })}
                  <td><button className="b-ln b-sm" onClick={() => setAdj({ employee_id: p.id, leave_type_id: '', days: '', kind: 'adjustment', note: '' })}>Adjust</button></td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={types.length + 2}><Empty>No employees</Empty></td></tr>}
            </tbody>
          </table></div>
        )}
      </div>

      <div className="card sec">
        <h3>Year-end closing · FY {fyLabel(fy)}</h3>
        <p className="sm">At the end of March, run year-end to carry unused balance into the next financial year. Types with carry forward: <b>{cfTypes.map(t => `${t.code}${t.carry_forward_max != null ? ` (max ${num(t.carry_forward_max)})` : ''}`).join(', ') || 'none'}</b>. All other balances lapse.</p>
        {closed && <div className="alert ok">Closed on {fmt(closed.closed_at)} by {byId[closed.closed_by]?.full_name || 'HR'}. Running it again replaces the earlier carry-forward (use this if you approved more leave later).</div>}
        <button className="b-am" onClick={closeYear} disabled={!cfTypes.length}>Run year-end for FY {fyLabel(fy)} → FY {fyLabel(fy + 1)}</button>
      </div>

      {adj && <AdjustModal init={adj} fy={fy} onClose={() => setAdj(null)} onSaved={() => { setAdj(null); bal.reload(); toast('Balance adjusted ✔'); }} />}
      {hist && <HistoryModal {...hist} fy={fy} typeById={typeById} onClose={() => setHist(null)} />}
    </>
  );
}

function AdjustModal({ init, fy, onClose, onSaved }) {
  const { activePeople, types } = useApp();
  const [f, setF] = useState(init);
  const [err, setErr] = useState('');
  const set = k => e => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    if (!f.employee_id || !f.leave_type_id) return setErr('Choose employee and leave type');
    const d = parseFloat(f.days);
    if (!d || Math.round(d * 2) !== d * 2) return setErr('Days must be a non-zero multiple of 0.5 (use negative to deduct)');
    const { error } = await supabase.from('leave_ledger').insert({ employee_id: f.employee_id, leave_type_id: f.leave_type_id, fy, kind: f.kind, days: d, note: f.note.trim() || null });
    if (error) return setErr(error.message);
    onSaved();
  }
  return (
    <Modal open title={`Adjust balance · FY ${fyLabel(fy)}`} onClose={onClose}>
      <form onSubmit={save}>
        {err && <div className="alert err">{err}</div>}
        <div className="field"><label>Employee</label><select value={f.employee_id} onChange={set('employee_id')}><option value="">Select…</option>{activePeople.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
        <div className="field"><label>Leave type</label><select value={f.leave_type_id} onChange={set('leave_type_id')}><option value="">Select…</option>{types.filter(t => !t.unlimited).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <div className="field" style={{ flex: 1 }}><label>Days (+ add / − deduct)</label><input type="number" step="0.5" value={f.days} onChange={set('days')} placeholder="e.g. 2 or -1" /></div>
          <div className="field" style={{ flex: 1 }}><label>Kind</label><select value={f.kind} onChange={set('kind')}><option value="adjustment">Adjustment</option><option value="opening">Opening balance</option><option value="carry_forward">Carry forward</option></select></div>
        </div>
        <div className="field"><label>Note (visible to the employee)</label><input value={f.note} onChange={set('note')} placeholder="e.g. Balance from old sheet" /></div>
        <div className="row"><button className="b-gr">Save</button><button type="button" className="b-ln" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function HistoryModal({ p, t, b, fy, onClose }) {
  const { toast } = useApp();
  const led = useLoad(() => supabase.from('leave_ledger').select('*').eq('employee_id', p.id).eq('leave_type_id', t.id).eq('fy', fy).order('created_at').then(must), [p.id, t.id, fy]);
  const req = useLoad(() => supabase.from('leave_requests').select('*').eq('employee_id', p.id).eq('leave_type_id', t.id).eq('fy', fy).eq('status', 'approved').order('from_date').then(must), [p.id, t.id, fy]);
  async function delRow(l) {
    if (!confirm('Delete this entry?')) return;
    const { error } = await supabase.from('leave_ledger').delete().eq('id', l.id);
    if (error) return toast(error.message, 'err');
    led.reload();
  }
  return (
    <Modal open wide title={`${p.full_name} · ${t.name} · FY ${fyLabel(fy)}`} onClose={onClose}>
      <div className="row" style={{ gap: 18, marginBottom: 12 }}>
        <span>Quota credited: <b>{num(b?.entitled || 0)}</b></span><span>Added: <b>{num(b?.ledger || 0)}</b></span>
        <span>Used: <b>{num(b?.used || 0)}</b></span><span>Pending: <b>{num(b?.pending || 0)}</b></span><span>Balance: <b>{num(b?.balance || 0)}</b></span>
      </div>
      <label>Credits & adjustments</label>
      {led.loading ? <Loading /> : (
        <div className="tw"><table><tbody>
          {(led.data || []).map(l => <tr key={l.id}><td>{fmt(l.created_at)}</td><td>{l.kind.replace('_', ' ')}</td><td className={l.days < 0 ? 'neg' : 'ok'}>{l.days > 0 ? '+' : ''}{num(l.days)}</td><td className="wrap">{l.note}</td>
            <td>{l.kind !== 'comp_off' && <button className="b-ln b-sm" onClick={() => delRow(l)}>Delete</button>}</td></tr>)}
          {!(led.data || []).length && <tr><td><Empty>None</Empty></td></tr>}
        </tbody></table></div>
      )}
      <label style={{ marginTop: 12 }}>Approved leave</label>
      {req.loading ? <Loading /> : (
        <div className="tw"><table><tbody>
          {(req.data || []).map(r => <tr key={r.id}><td><TypeTag type={t} /></td><td>{fmt(r.from_date)} – {fmt(r.to_date)}</td><td className="neg">−{num(r.days)}</td><td className="wrap">{r.reason}</td></tr>)}
          {!(req.data || []).length && <tr><td><Empty>None</Empty></td></tr>}
        </tbody></table></div>
      )}
    </Modal>
  );
}
