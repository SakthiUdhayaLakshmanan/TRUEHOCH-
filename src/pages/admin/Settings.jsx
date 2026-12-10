import { useState } from 'react';
import { useApp } from '../../AppContext';
import { supabase } from '../../lib/supabase';
import { DAY_NAMES } from '../../lib/util';

export default function Settings() {
  const { settings, reload, toast } = useApp();
  const [f, setF] = useState({ company_name: settings.company_name || '', hr_email: settings.hr_email || '', weekly_off: settings.weekly_off || [0, 6] });
  const [busy, setBusy] = useState(false);
  const toggle = d => setF(x => ({ ...x, weekly_off: x.weekly_off.includes(d) ? x.weekly_off.filter(y => y !== d) : [...x.weekly_off, d].sort() }));

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.from('settings').update({ company_name: f.company_name.trim() || 'TRUEHOCH Technologies', hr_email: f.hr_email.trim() || null, weekly_off: f.weekly_off }).eq('id', 1);
    setBusy(false);
    if (error) return toast(error.message, 'err');
    await reload(); toast('Settings saved ✔');
  }

  return (
    <form className="card" onSubmit={save} style={{ maxWidth: 620 }}>
      <div className="field"><label>Company name</label><input value={f.company_name} onChange={e => setF({ ...f, company_name: e.target.value })} /></div>
      <div className="field"><label>Shared HR email (optional)</label><input type="email" value={f.hr_email} onChange={e => setF({ ...f, hr_email: e.target.value })} placeholder="hr@yourcompany.com" />
        <div className="sm">Receives a copy of every “HR approval needed” email, in addition to all HR Admin users.</div></div>
      <div className="field"><label>Weekly off days</label>
        <div className="row">{DAY_NAMES.map((d, i) => <label key={d} className="ck"><input type="checkbox" checked={f.weekly_off.includes(i)} onChange={() => toggle(i)} /> {d.slice(0, 3)}</label>)}</div>
        <div className="sm">Weekly offs are not counted as leave. Changing this does not recalculate requests that were already submitted.</div></div>
      <button className="b-pr" disabled={busy}>Save settings</button>
    </form>
  );
}
