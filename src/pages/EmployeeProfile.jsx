import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApp } from '../AppContext';
import { supabase, must } from '../lib/supabase';
import { fetchBalances } from '../lib/data';
import { Avatar, BalanceCard, Chip, Empty, Loading, Person, TypeTag, useLoad } from '../components/ui';
import EmployeeForm from '../components/EmployeeForm';
import { currentFY, fmt, fmtLong, fyLabel, fyOptions, num } from '../lib/util';
import { Pencil } from 'lucide-react';

export default function EmployeeProfile() {
  const { id } = useParams();
  const { me, byId, people, types, typeById, isHR } = useApp();
  const p = byId[id];
  const [fy, setFy] = useState(currentFY());
  const [edit, setEdit] = useState(false);
  const canSee = p && (isHR || p.id === me.id || p.manager_id === me.id);
  const bal = useLoad(() => (canSee ? fetchBalances(fy, id) : []), [id, fy, canSee]);
  const reqs = useLoad(() => (canSee ? supabase.from('leave_requests').select('*').eq('employee_id', id).eq('fy', fy).order('from_date', { ascending: false }).then(must) : []), [id, fy, canSee]);

  if (!p) return <div className="card"><Empty>Employee not found. <Link to="/directory">Back to directory</Link></Empty></div>;
  const reports = people.filter(x => x.manager_id === p.id && x.is_active);

  return (
    <>
      <div className="card sec">
        <div className="row" style={{ gap: 18, alignItems: 'flex-start' }}>
          <Avatar person={p} size={72} />
          <div style={{ flex: 1, minWidth: 240 }}>
            <h2 style={{ fontSize: 20 }}>{p.full_name} {!p.is_active && <span className="chip Cancelled">Inactive</span>} {p.role === 'hr' && <span className="chip Forwarded">HR</span>}</h2>
            <div className="mu">{[p.designation, p.department].filter(Boolean).join(' · ') || '—'}</div>
            <div className="kv" style={{ marginTop: 12 }}>
              <span>Employee code</span><span>{p.emp_code || '-'}</span>
              <span>Email</span><span><a href={`mailto:${p.email}`}>{p.email}</a></span>
              <span>Phone</span><span>{p.phone ? <a href={`tel:${p.phone}`}>{p.phone}</a> : '-'}</span>
              <span>Reporting manager</span><span>{p.manager_id ? <Link to={`/directory/${p.manager_id}`}>{byId[p.manager_id]?.full_name}</Link> : '-'}</span>
              <span>Date of joining</span><span>{fmtLong(p.date_of_joining)}</span>
              {(canSee) && <><span>Date of birth</span><span>{fmtLong(p.date_of_birth)}</span></>}
            </div>
          </div>
          {isHR && <button className="b-ln" onClick={() => setEdit(true)}><Pencil size={16} className="i" /> Edit</button>}
        </div>
        {reports.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <label>Direct reports ({reports.length})</label>
            <div className="row" style={{ gap: 16 }}>{reports.map(r => <Link key={r.id} to={`/directory/${r.id}`}><Person person={r} sub={r.designation} /></Link>)}</div>
          </div>
        )}
      </div>

      {canSee && (
        <>
          <div className="sec-h">
            <h3 style={{ color: 'var(--pr)', fontSize: 16 }}>Leave · FY {fyLabel(fy)}</h3>
            <select value={fy} onChange={e => setFy(+e.target.value)} style={{ width: 'auto' }}>{fyOptions().map(y => <option key={y} value={y}>FY {fyLabel(y)}</option>)}</select>
          </div>
          {bal.loading ? <Loading /> : <div className="cards">{types.map(t => <BalanceCard key={t.id} type={t} b={(bal.data || []).find(b => b.leave_type_id === t.id)} />)}</div>}
          <div className="card sec">
            <div className="tw"><table>
              <thead><tr><th>Type</th><th>From</th><th>To</th><th>Days</th><th>Reason</th><th>Status</th></tr></thead>
              <tbody>
                {(reqs.data || []).map(r => (
                  <tr key={r.id}><td><TypeTag type={typeById[r.leave_type_id]} /></td><td>{fmt(r.from_date)}</td><td>{fmt(r.to_date)}</td><td>{num(r.days)}</td><td className="wrap">{r.reason}</td><td><Chip status={r.status} /></td></tr>
                ))}
                {!reqs.loading && !(reqs.data || []).length && <tr><td colSpan={6}><Empty>No leave in this year</Empty></td></tr>}
              </tbody>
            </table></div>
          </div>
        </>
      )}
      {edit && <EmployeeForm employee={p} onClose={() => setEdit(false)} />}
    </>
  );
}
