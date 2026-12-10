import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../AppContext';
import { api } from '../../lib/supabase';
import { downloadExcel, readSheet } from '../../lib/excel';
import { Empty, Modal, Person } from '../../components/ui';
import EmployeeForm from '../../components/EmployeeForm';
import { currentFY, fmt, fyLabel, fyOptions } from '../../lib/util';

export default function Employees() {
  const { people, byId, me, reload, toast } = useApp();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [status, setStatus] = useState('active');
  const [edit, setEdit] = useState(undefined); // undefined = closed, null = new, object = edit
  const [importOpen, setImportOpen] = useState(false);
  const [pwInfo, setPwInfo] = useState(null);
  const depts = [...new Set(people.map(p => p.department).filter(Boolean))].sort();
  const s = q.toLowerCase();
  const list = people.filter(p => (status === 'all' || (status === 'active') === p.is_active) && (!dept || p.department === dept) &&
    (!s || [p.full_name, p.emp_code, p.email, p.designation].some(v => (v || '').toLowerCase().includes(s))));

  async function resetPw(p) {
    if (!confirm(`Reset password for ${p.full_name}? A new temporary password will be generated.`)) return;
    try { const r = await api('admin-users', { action: 'reset_password', user_id: p.id, send_email: true }); setPwInfo({ p, ...r }); }
    catch (e) { toast(e.message, 'err'); }
  }
  async function toggle(p) {
    const act = !p.is_active;
    if (!confirm(`${act ? 'Activate' : 'Deactivate'} ${p.full_name}? ${act ? '' : 'They will no longer be able to log in.'}`)) return;
    try { await api('admin-users', { action: 'set_active', user_id: p.id, active: act }); await reload(); toast(act ? 'Activated' : 'Deactivated'); }
    catch (e) { toast(e.message, 'err'); }
  }
  function exportX() {
    downloadExcel('Employees', [{ name: 'Employees', rows: list.map(p => ({ 'Emp code': p.emp_code || '', Name: p.full_name, Email: p.email, Role: p.role, Manager: byId[p.manager_id]?.full_name || '', 'Manager email': byId[p.manager_id]?.email || '', Department: p.department || '', Designation: p.designation || '', Phone: p.phone || '', 'Date of joining': p.date_of_joining || '', 'Date of birth': p.date_of_birth || '', Status: p.is_active ? 'Active' : 'Inactive' })) }]);
  }

  return (
    <>
      <div className="card fb">
        <div><label>Search</label><input placeholder="Name, code, email…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div><label>Department</label><select value={dept} onChange={e => setDept(e.target.value)}><option value="">All</option>{depts.map(d => <option key={d}>{d}</option>)}</select></div>
        <div><label>Status</label><select value={status} onChange={e => setStatus(e.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></select></div>
        <div className="grow0 row">
          <button className="b-gr" onClick={() => setEdit(null)}>+ Add employee</button>
          <button className="b-pr" onClick={() => setImportOpen(true)}>⬆ Import</button>
          <button className="b-ln" onClick={exportX}>⬇ Excel</button>
        </div>
      </div>
      <div className="card">
        <div className="tw"><table>
          <thead><tr><th>Employee</th><th>Code</th><th>Email</th><th>Department</th><th>Manager</th><th>Joined</th><th>Role</th><th></th></tr></thead>
          <tbody>
            {list.map(p => (
              <tr key={p.id} style={p.is_active ? null : { opacity: .6 }}>
                <td><Link to={`/directory/${p.id}`}><Person person={p} sub={p.designation} /></Link></td>
                <td>{p.emp_code || '-'}</td><td>{p.email}</td><td>{p.department || '-'}</td>
                <td>{byId[p.manager_id]?.full_name || <span className="mu">—</span>}</td>
                <td>{fmt(p.date_of_joining)}</td>
                <td>{p.role === 'hr' ? <span className="chip Forwarded">HR</span> : 'Employee'}{p.must_change_password && <div className="sm">Not logged in yet</div>}</td>
                <td className="row" style={{ flexWrap: 'nowrap' }}>
                  <button className="b-ln b-sm" onClick={() => setEdit(p)}>Edit</button>
                  <button className="b-ln b-sm" onClick={() => resetPw(p)}>Reset password</button>
                  {p.id !== me.id && <button className={`b-sm ${p.is_active ? 'b-ln' : 'b-gr'}`} onClick={() => toggle(p)}>{p.is_active ? 'Deactivate' : 'Activate'}</button>}
                </td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={8}><Empty>No employees found</Empty></td></tr>}
          </tbody>
        </table></div>
        <div className="tfoot">{list.length} employee(s)</div>
      </div>

      {edit !== undefined && <EmployeeForm employee={edit} onClose={() => setEdit(undefined)} />}
      {importOpen && <ImportModal onClose={() => setImportOpen(false)} />}
      <Modal open={!!pwInfo} title="Password reset" onClose={() => setPwInfo(null)}>
        {pwInfo && <>
          <p>New temporary password for <b>{pwInfo.p.full_name}</b>: <span className="pw">{pwInfo.password}</span></p>
          <p className="sm">{pwInfo.mailed ? 'It was also emailed to the employee.' : 'Share it securely. They must change it at next login.'}</p>
          <button className="b-ln" onClick={() => setPwInfo(null)}>Done</button>
        </>}
      </Modal>
    </>
  );
}

const BASE_COLS = ['emp_code', 'full_name', 'email', 'role', 'manager_email', 'department', 'designation', 'phone', 'date_of_joining', 'date_of_birth'];

function normDate(v) {
  if (!v) return '';
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // dd/mm/yyyy
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  const d = new Date(s);
  return Number.isNaN(+d) ? '' : d.toISOString().slice(0, 10);
}
const normKey = k => String(k).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function ImportModal({ onClose }) {
  const { types, reload } = useApp();
  const [fy, setFy] = useState(currentFY());
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendEmail, setSendEmail] = useState(false);
  const [results, setResults] = useState(null);
  const balTypes = types.filter(t => !t.unlimited);

  function template() {
    const ex = { emp_code: 'TH001', full_name: 'Mathan', email: 'mathan@truehoch.com', role: 'employee', manager_email: '', department: 'Engineering', designation: 'Software Engineer', phone: '', date_of_joining: '2023-06-15', date_of_birth: '' };
    for (const t of balTypes) ex[`opening ${t.code}`] = '';
    downloadExcel('Employee-Import-Template', [{ name: 'Employees', rows: [ex] }]);
  }

  async function onFile(e) {
    setErr(''); setRows(null); setResults(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await readSheet(file);
      const parsed = raw.map(r => {
        const o = { balances: {} };
        for (const [k, v] of Object.entries(r)) {
          const nk = normKey(k);
          const bm = nk.match(/^opening_(.+)$/);
          if (bm) { if (String(v).trim() !== '') o.balances[bm[1].toUpperCase()] = v; }
          else if (BASE_COLS.includes(nk)) o[nk] = String(v ?? '').trim();
          else if (nk === 'name') o.full_name = String(v ?? '').trim();
        }
        o.date_of_joining = normDate(o.date_of_joining);
        o.date_of_birth = normDate(o.date_of_birth);
        o._err = !o.email ? 'Missing email' : !o.full_name ? 'Missing name' : '';
        return o;
      }).filter(o => o.email || o.full_name);
      if (!parsed.length) throw new Error('No rows found. Use the template columns.');
      setRows(parsed);
    } catch (e2) { setErr(e2.message); }
  }

  async function run() {
    setBusy(true); setErr('');
    try {
      const r = await api('admin-users', { action: 'import', fy, send_email: sendEmail, rows: rows.filter(x => !x._err).map(({ _err, ...x }) => x) });
      setResults(r.results);
      await reload();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <Modal open wide title="Import employees & opening balances" onClose={onClose}>
      {err && <div className="alert err">{err}</div>}
      {!results ? (
        <>
          <ol className="sm" style={{ paddingLeft: 18, marginTop: 0 }}>
            <li>Download the template (Excel). Fill one row per employee. You can also upload a CSV with the same column names.</li>
            <li><b>manager_email</b> links the reporting manager (the manager can be in the same file).</li>
            <li><b>opening XX</b> columns (one per leave type code) set the balance brought forward from your old sheet into the chosen financial year. It is added on top of that year’s quota. Leave blank to skip.</li>
            <li>Existing employees (matched by email) are updated, not duplicated. New accounts get a temporary password.</li>
          </ol>
          <div className="fb">
            <div className="grow0"><button className="b-ln" onClick={template}>⬇ Download template</button></div>
            <div><label>Opening balances apply to</label><select value={fy} onChange={e => setFy(+e.target.value)}>{fyOptions().map(y => <option key={y} value={y}>FY {fyLabel(y)}</option>)}</select></div>
            <div><label>File (.xlsx / .csv)</label><input type="file" accept=".xlsx,.xls,.csv" onChange={onFile} /></div>
          </div>
          {balTypes.length === 0 && <div className="alert warn">No leave types yet – create leave types first if you want to import opening balances.</div>}
          {rows && (
            <>
              <div className="tw" style={{ maxHeight: 320, overflowY: 'auto' }}><table>
                <thead><tr><th>Name</th><th>Email</th><th>Code</th><th>Manager</th><th>Joined</th><th>Opening</th><th></th></tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={i}><td>{r.full_name}</td><td>{r.email}</td><td>{r.emp_code}</td><td className="sm">{r.manager_email}</td><td>{fmt(r.date_of_joining)}</td>
                    <td className="sm">{Object.entries(r.balances).map(([k, v]) => `${k} ${v}`).join(', ')}</td><td className="neg">{r._err}</td></tr>
                ))}</tbody>
              </table></div>
              <label className="ck" style={{ margin: '12px 0' }}><input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} /> Email login details to new employees</label>
              <div className="row">
                <button className="b-gr" disabled={busy || !rows.some(r => !r._err)} onClick={run}>{busy ? 'Importing… (please wait)' : `Import ${rows.filter(r => !r._err).length} employee(s)`}</button>
                <button className="b-ln" onClick={onClose}>Cancel</button>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <div className="alert ok">Import finished: {results.filter(r => r.status === 'created').length} created, {results.filter(r => r.status === 'updated').length} updated, {results.filter(r => r.status === 'error').length} errors.</div>
          <div className="tw" style={{ maxHeight: 340, overflowY: 'auto' }}><table>
            <thead><tr><th>Email</th><th>Result</th><th>Temporary password</th><th>Notes</th></tr></thead>
            <tbody>{results.map((r, i) => (
              <tr key={i}><td>{r.email}</td><td className={r.status === 'error' ? 'neg' : 'ok'}>{r.status}</td><td>{r.password ? <span className="pw">{r.password}</span> : '-'}</td><td className="sm">{r.error || r.warning || (r.mailed ? 'Emailed' : '')}</td></tr>
            ))}</tbody>
          </table></div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="b-pr" onClick={() => downloadExcel('Import-Results-with-passwords', [{ name: 'Results', rows: results.map(r => ({ Email: r.email, Result: r.status, 'Temporary password': r.password || '', Notes: r.error || r.warning || '' })) }])}>⬇ Download results (with passwords)</button>
            <button className="b-ln" onClick={onClose}>Done</button>
          </div>
          <p className="sm">Keep the password file safe and delete it after sharing passwords with employees.</p>
        </>
      )}
    </Modal>
  );
}
