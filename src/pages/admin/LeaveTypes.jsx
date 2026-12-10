import { useState } from 'react';
import { useApp } from '../../AppContext';
import { supabase } from '../../lib/supabase';
import { Empty, Modal } from '../../components/ui';
import { num } from '../../lib/util';

const PRESETS = [
  { code: 'CL', name: 'Casual Leave', color: '#0b5ea8', annual_quota: 12, accrual: 'yearly', allow_half_day: true },
  { code: 'SL', name: 'Sick Leave', color: '#dc2626', annual_quota: 12, accrual: 'yearly', allow_half_day: true },
  { code: 'EL', name: 'Earned Leave', color: '#16a34a', annual_quota: 15, accrual: 'monthly', allow_half_day: false, carry_forward: true, carry_forward_max: 30 },
  { code: 'CO', name: 'Comp-Off', color: '#7c3aed', is_comp_off: true, allow_half_day: true, annual_quota: null },
  { code: 'LOP', name: 'Loss of Pay', color: '#64748b', unlimited: true, is_paid: false, allow_half_day: true, annual_quota: null },
];
const BLANK = { code: '', name: '', color: '#0b5ea8', annual_quota: '', accrual: 'yearly', unlimited: false, is_paid: true, allow_half_day: true, carry_forward: false, carry_forward_max: '', is_comp_off: false, active: true, sort_order: 0 };

export default function LeaveTypes() {
  const { allTypes, reload, toast } = useApp();
  const [edit, setEdit] = useState(null);

  const kind = t => t.is_comp_off ? 'Comp-Off (earned by requests)' : t.unlimited ? 'No limit' : `${num(t.annual_quota || 0)} / year · ${t.accrual === 'monthly' ? 'monthly accrual' : 'credited on 1 April'}`;

  return (
    <>
      <div className="alert info">
        Set up the leave types your company offers. <b>Quota</b> is per financial year (Apr–Mar). <b>Monthly accrual</b> credits quota÷12 each month; otherwise the full quota is available on 1 April (pro-rated for mid-year joiners).
        Use a <b>Comp-Off</b> type for days earned by working on holidays, and a <b>No limit</b> unpaid type for Loss of Pay.
      </div>
      <div className="card sec">
        <div className="sec-h"><h3>Leave types</h3><button className="b-gr" onClick={() => setEdit({ ...BLANK, sort_order: allTypes.length })}>+ Add leave type</button></div>
        <div className="tw"><table>
          <thead><tr><th>Code</th><th>Name</th><th>Quota / rule</th><th>Half day</th><th>Carry forward</th><th>Paid</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {allTypes.map(t => (
              <tr key={t.id} style={t.active ? null : { opacity: .55 }}>
                <td><span className="tag" style={{ '--c': t.color }}>{t.code}</span></td><td><b>{t.name}</b></td><td>{kind(t)}</td>
                <td>{t.allow_half_day ? 'Yes' : 'No'}</td>
                <td>{t.carry_forward ? `Yes${t.carry_forward_max != null ? ` (max ${num(t.carry_forward_max)})` : ' (no max)'}` : 'No'}</td>
                <td>{t.is_paid ? 'Paid' : 'Unpaid'}</td><td>{t.active ? 'Active' : 'Inactive'}</td>
                <td><button className="b-ln b-sm" onClick={() => setEdit({ ...BLANK, ...t, annual_quota: t.annual_quota ?? '', carry_forward_max: t.carry_forward_max ?? '' })}>Edit</button></td>
              </tr>
            ))}
            {!allTypes.length && <tr><td colSpan={8}><Empty>No leave types yet. Add your own, or start from a common template below.</Empty></td></tr>}
          </tbody>
        </table></div>
      </div>
      {PRESETS.some(p => !allTypes.find(t => t.code === p.code)) && (
        <div className="card sec">
          <h3>Quick add (common Indian setup – edit after adding)</h3>
          <div className="row" style={{ marginTop: 10 }}>
            {PRESETS.filter(p => !allTypes.find(t => t.code === p.code) && !(p.is_comp_off && allTypes.some(t => t.is_comp_off))).map(p => (
              <button key={p.code} className="b-ln" onClick={() => setEdit({ ...BLANK, ...p, annual_quota: p.annual_quota ?? '', carry_forward_max: p.carry_forward_max ?? '', sort_order: allTypes.length })}>+ {p.name}</button>
            ))}
          </div>
        </div>
      )}
      {edit && <TypeForm t={edit} onClose={() => setEdit(null)} onSaved={async () => { await reload(); setEdit(null); toast('Leave type saved ✔'); }} />}
    </>
  );
}

function TypeForm({ t, onClose, onSaved }) {
  const { allTypes, toast } = useApp();
  const [f, setF] = useState(t);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const mode = f.is_comp_off ? 'comp' : f.unlimited ? 'unl' : 'quota';

  async function save(e) {
    e.preventDefault();
    if (!f.code.trim() || !f.name.trim()) return setErr('Code and name are required');
    if (mode === 'quota' && (f.annual_quota === '' || +f.annual_quota < 0)) return setErr('Enter the yearly quota');
    if (f.is_comp_off && allTypes.some(x => x.is_comp_off && x.id !== f.id)) return setErr('Only one Comp-Off type is allowed');
    const row = {
      code: f.code.trim().toUpperCase(), name: f.name.trim(), color: f.color, active: f.active, sort_order: +f.sort_order || 0,
      annual_quota: mode === 'quota' ? +f.annual_quota : null, accrual: f.accrual, unlimited: mode === 'unl', is_comp_off: mode === 'comp',
      is_paid: f.is_paid, allow_half_day: f.allow_half_day, carry_forward: mode !== 'unl' && f.carry_forward,
      carry_forward_max: mode !== 'unl' && f.carry_forward && f.carry_forward_max !== '' ? +f.carry_forward_max : null,
    };
    setBusy(true);
    const { error } = f.id ? await supabase.from('leave_types').update(row).eq('id', f.id) : await supabase.from('leave_types').insert(row);
    setBusy(false);
    if (error) return setErr(error.message.includes('duplicate') ? 'This code is already used' : error.message);
    onSaved();
  }
  async function del() {
    if (!confirm(`Delete ${f.name}? This only works if it has never been used – otherwise set it Inactive.`)) return;
    const { error } = await supabase.from('leave_types').delete().eq('id', f.id);
    if (error) return toast('Cannot delete – it is used by leave requests. Mark it Inactive instead.', 'err');
    onSaved();
  }

  return (
    <Modal open title={f.id ? `Edit ${f.name}` : 'New leave type'} onClose={onClose}>
      <form onSubmit={save}>
        {err && <div className="alert err">{err}</div>}
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <div className="field" style={{ width: 110 }}><label>Code</label><input value={f.code} maxLength={6} onChange={e => set('code', e.target.value)} placeholder="CL" /></div>
          <div className="field" style={{ flex: 1 }}><label>Name</label><input value={f.name} onChange={e => set('name', e.target.value)} placeholder="Casual Leave" /></div>
          <div className="field" style={{ width: 70 }}><label>Colour</label><input type="color" value={f.color} onChange={e => set('color', e.target.value)} style={{ padding: 2, height: 40 }} /></div>
        </div>
        <div className="field"><label>Balance rule</label>
          <select value={mode} onChange={e => { const m = e.target.value; setF(x => ({ ...x, unlimited: m === 'unl', is_comp_off: m === 'comp', is_paid: m === 'unl' ? false : x.is_paid })); }}>
            <option value="quota">Yearly quota</option><option value="comp">Comp-Off (credited when comp-off requests are approved)</option><option value="unl">No limit (e.g. Loss of Pay)</option>
          </select></div>
        {mode === 'quota' && (
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <div className="field" style={{ flex: 1 }}><label>Quota per year (days)</label><input type="number" step="0.5" min="0" value={f.annual_quota} onChange={e => set('annual_quota', e.target.value)} /></div>
            <div className="field" style={{ flex: 1 }}><label>Credit</label><select value={f.accrual} onChange={e => set('accrual', e.target.value)}><option value="yearly">All on 1 April</option><option value="monthly">Monthly accrual (quota ÷ 12)</option></select></div>
          </div>
        )}
        <label className="ck" style={{ marginBottom: 8 }}><input type="checkbox" checked={f.allow_half_day} onChange={e => set('allow_half_day', e.target.checked)} /> Allow half-day leave</label>
        {mode !== 'unl' && (
          <div className="row" style={{ marginBottom: 8 }}>
            <label className="ck"><input type="checkbox" checked={f.carry_forward} onChange={e => set('carry_forward', e.target.checked)} /> Carry forward unused balance at year-end</label>
            {f.carry_forward && <input type="number" step="0.5" min="0" style={{ width: 130 }} placeholder="Max (blank = all)" value={f.carry_forward_max} onChange={e => set('carry_forward_max', e.target.value)} />}
          </div>
        )}
        <label className="ck" style={{ marginBottom: 8 }}><input type="checkbox" checked={f.is_paid} onChange={e => set('is_paid', e.target.checked)} /> Paid leave</label>
        <label className="ck" style={{ marginBottom: 12 }}><input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)} /> Active (employees can apply)</label>
        <div className="field"><label>Display order</label><input type="number" value={f.sort_order} onChange={e => set('sort_order', e.target.value)} style={{ width: 100 }} /></div>
        <div className="row">
          <button className="b-gr" disabled={busy}>Save</button>
          <button type="button" className="b-ln" onClick={onClose}>Cancel</button>
          {f.id && <button type="button" className="b-ln right" style={{ color: 'var(--rd)' }} onClick={del}>Delete</button>}
        </div>
      </form>
    </Modal>
  );
}
