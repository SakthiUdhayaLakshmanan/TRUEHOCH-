import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../AppContext';
import { Avatar, Empty } from '../components/ui';

export default function Directory() {
  const { activePeople, byId } = useApp();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const depts = [...new Set(activePeople.map(p => p.department).filter(Boolean))].sort();
  const s = q.toLowerCase();
  const list = activePeople.filter(p => (!dept || p.department === dept) &&
    (!s || [p.full_name, p.emp_code, p.designation, p.email, p.department].some(v => (v || '').toLowerCase().includes(s))));

  return (
    <>
      <div className="card fb">
        <div><label>Search</label><input placeholder="Name, code, designation, email…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div><label>Department</label><select value={dept} onChange={e => setDept(e.target.value)}><option value="">All departments</option>{depts.map(d => <option key={d}>{d}</option>)}</select></div>
        <div className="grow0 sm" style={{ paddingBottom: 10 }}>{list.length} people</div>
      </div>
      <div className="dir">
        {list.map(p => (
          <div key={p.id} className="card" onClick={() => nav(`/directory/${p.id}`)}>
            <Avatar person={p} size={48} />
            <div style={{ minWidth: 0 }}>
              <b>{p.full_name}</b>
              <small>{p.designation || '—'}{p.department ? ` · ${p.department}` : ''}</small>
              <small style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.email}</small>
              {p.manager_id && <small>Reports to {byId[p.manager_id]?.full_name}</small>}
            </div>
          </div>
        ))}
      </div>
      {!list.length && <div className="card"><Empty>No one found</Empty></div>}
    </>
  );
}
