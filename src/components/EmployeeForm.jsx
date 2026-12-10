import { useState } from 'react';
import { useApp } from '../AppContext';
import { api, supabase } from '../lib/supabase';
import { Modal } from './ui';

const EMPTY = { full_name: '', email: '', emp_code: '', role: 'employee', manager_id: '', department: '', designation: '', phone: '', date_of_joining: '', date_of_birth: '' };

/** Add (employee=null) or edit an employee. HR only. */
export default function EmployeeForm({ employee, onClose, onSaved }) {
  const { people, byId, reload, toast } = useApp();
  const isNew = !employee;
  const [f, setF] = useState(() => ({ ...EMPTY, ...(employee || {}), manager_id: employee?.manager_id || '' }));
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [created, setCreated] = useState(null);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const depts = [...new Set(people.map(p => p.department).filter(Boolean))].sort();
  const desigs = [...new Set(people.map(p => p.designation).filter(Boolean))].sort();

  function cycle(mid) {
    let cur = mid, guard = 0;
    while (cur && guard++ < 100) { if (cur === employee?.id) return true; cur = byId[cur]?.manager_id; }
    return false;
  }

  async function save(e) {
    e.preventDefault();
    setErr('');
    if (!f.full_name.trim()) return setErr('Full name is required');
    if (isNew && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) return setErr('Enter a valid email');
    if (f.manager_id && !isNew && cycle(f.manager_id)) return setErr('This manager reports (directly or indirectly) to this employee');
    const payload = {
      full_name: f.full_name.trim(), emp_code: f.emp_code?.trim() || null, role: f.role, manager_id: f.manager_id || null,
      department: f.department?.trim() || null, designation: f.designation?.trim() || null, phone: f.phone?.trim() || null,
      date_of_joining: f.date_of_joining || null, date_of_birth: f.date_of_birth || null,
    };
    setBusy(true);
    try {
      if (isNew) {
        const r = await api('admin-users', { action: 'create', employee: { ...payload, email: f.email.trim().toLowerCase() }, send_email: sendEmail });
        setCreated(r);
        await reload();
      } else {
        const { error } = await supabase.from('profiles').update(payload).eq('id', employee.id);
        if (error) throw new Error(error.message.includes('emp_code') ? 'This employee code is already used' : error.message);
        await reload();
        toast('Employee updated ✔');
        onSaved?.(); onClose();
      }
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }

  if (created) {
    return (
      <Modal open title="Employee account created" onClose={() => { onSaved?.(); onClose(); }}>
        <div className="alert ok">Account created for <b>{created.email}</b>.</div>
        <p>Temporary password: <span className="pw">{created.password}</span></p>
        <p className="sm">{created.mailed ? 'Login details were emailed to the employee.' : 'Share this password with the employee securely. They will be asked to change it at first login.'}</p>
        <div className="row">
          <button className="b-pr" onClick={() => { navigator.clipboard?.writeText(`Login: ${location.origin}\nEmail: ${created.email}\nTemporary password: ${created.password}`); toast('Copied'); }}>Copy login details</button>
          <button className="b-ln" onClick={() => { onSaved?.(); onClose(); }}>Done</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open wide title={isNew ? 'Add employee' : `Edit · ${employee.full_name}`} onClose={onClose}>
      <form onSubmit={save}>
        {err && <div className="alert err">{err}</div>}
        <div className="form-grid">
          <div className="field"><label>Full name *</label><input value={f.full_name} onChange={set('full_name')} autoFocus /></div>
          <div className="field"><label>Work email {isNew ? '*' : '(login – cannot be changed here)'}</label><input type="email" value={f.email} onChange={set('email')} disabled={!isNew} /></div>
          <div className="field"><label>Employee code</label><input value={f.emp_code || ''} onChange={set('emp_code')} placeholder="e.g. TH001" /></div>
          <div className="field"><label>Role</label><select value={f.role} onChange={set('role')}><option value="employee">Employee</option><option value="hr">HR Admin</option></select></div>
          <div className="field"><label>Reporting manager</label>
            <select value={f.manager_id} onChange={set('manager_id')}>
              <option value="">— None (requests go to HR) —</option>
              {people.filter(p => p.is_active && p.id !== employee?.id).map(p => <option key={p.id} value={p.id}>{p.full_name}{p.designation ? ` · ${p.designation}` : ''}</option>)}
            </select></div>
          <div className="field"><label>Department</label><input list="depts" value={f.department || ''} onChange={set('department')} /><datalist id="depts">{depts.map(d => <option key={d} value={d} />)}</datalist></div>
          <div className="field"><label>Designation</label><input list="desigs" value={f.designation || ''} onChange={set('designation')} /><datalist id="desigs">{desigs.map(d => <option key={d} value={d} />)}</datalist></div>
          <div className="field"><label>Phone</label><input value={f.phone || ''} onChange={set('phone')} /></div>
          <div className="field"><label>Date of joining</label><input type="date" value={f.date_of_joining || ''} onChange={set('date_of_joining')} /></div>
          <div className="field"><label>Date of birth</label><input type="date" value={f.date_of_birth || ''} onChange={set('date_of_birth')} /></div>
        </div>
        <p className="sm">Date of joining is used to pro-rate leave quotas for people who join mid-year.</p>
        {isNew && <label className="ck" style={{ marginBottom: 12 }}><input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} /> Email login details to the employee (needs Resend set up)</label>}
        <div className="row">
          <button className="b-gr" disabled={busy}>{busy ? 'Saving…' : isNew ? 'Create account' : 'Save changes'}</button>
          <button type="button" className="b-ln" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
