import { useMemo, useState } from 'react';
import { useApp } from '../AppContext';
import { fetchCalendar, coveringOn } from '../lib/data';
import { Chip, Empty, Loading, MonthGrid, Person, TypeTag, useLoad, useMonth } from '../components/ui';
import { dow, fmt, fmtLong, num, todayISO, ymd } from '../lib/util';
import { PartyPopper } from 'lucide-react';

export default function LeaveCalendar() {
  const { me, byId, typeById, holidays, weeklyOff, people, isHR } = useApp();
  const [ym, nav] = useMonth();
  const [sel, setSel] = useState(todayISO());
  const [scope, setScope] = useState('all');
  const [dept, setDept] = useState('');
  const from = ymd(ym.y, ym.m, 1), to = ymd(ym.y, ym.m, new Date(Date.UTC(ym.y, ym.m + 1, 0)).getUTCDate());
  const cal = useLoad(() => fetchCalendar(from, to), [from]);
  const hmap = useMemo(() => new Map(holidays.map(h => [h.date, h.name])), [holidays]);
  const depts = [...new Set(people.map(p => p.department).filter(Boolean))].sort();

  const myTeam = new Set([me.id, me.manager_id, ...people.filter(p => p.manager_id === me.id || (me.manager_id && p.manager_id === me.manager_id)).map(p => p.id)]);
  const list = (cal.data || []).filter(r =>
    (scope === 'all' || myTeam.has(r.employee_id)) && (!dept || byId[r.employee_id]?.department === dept));
  const dayList = coveringOn(list, sel);

  return (
    <div className="two">
      <div className="card">
        <div className="fb">
          <div><label>Show</label><select value={scope} onChange={e => setScope(e.target.value)}><option value="all">Everyone</option><option value="team">My team</option></select></div>
          <div><label>Department</label><select value={dept} onChange={e => setDept(e.target.value)}><option value="">All departments</option>{depts.map(d => <option key={d}>{d}</option>)}</select></div>
        </div>
        {cal.loading && <Loading />}
        <MonthGrid year={ym.y} month={ym.m} onNav={nav} renderDay={k => {
          const h = hmap.get(k), off = weeklyOff.includes(dow(k)), on = coveringOn(list, k);
          return {
            cls: [h || off ? 'off' : '', sel === k ? 'sel' : '', k === todayISO() ? 'today' : ''].join(' '),
            onClick: () => setSel(k),
            body: <>
              {h && <div className="sm">{h}</div>}
              {on.slice(0, 3).map(r => (
                <span key={r.id} className="pill" style={{ '--c': typeById[r.leave_type_id]?.color, opacity: r.status === 'approved' ? 1 : .6 }}>
                  {byId[r.employee_id]?.full_name.split(' ')[0]}{r.status !== 'approved' ? ' ?' : ''}
                </span>
              ))}
              {on.length > 3 && <div className="sm">+{on.length - 3} more</div>}
            </>,
          };
        }} />
        <div className="legend">
          <span><i style={{ background: '#dc262640' }} />Holiday / weekly off</span>
          <span>Name = approved leave · “?” = pending {isHR ? '' : '(your team only)'}</span>
        </div>
      </div>
      <div className="card">
        <h3 style={{ color: 'var(--pr)', fontSize: 16 }}>{fmtLong(sel)}</h3>
        {hmap.get(sel) && <div className="alert info" style={{ marginTop: 8 }}><PartyPopper size={16} className="i" /> {hmap.get(sel)}</div>}
        {dayList.length ? dayList.map(r => (
          <div key={r.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--bd)' }}>
            <div className="row"><Person person={byId[r.employee_id]} sub={byId[r.employee_id]?.department} /><span className="right"><TypeTag type={typeById[r.leave_type_id]} /></span></div>
            <div className="row sm" style={{ marginTop: 4 }}>
              <span>{fmt(r.from_date)}{r.to_date !== r.from_date && ` – ${fmt(r.to_date)}`} · {num(r.days)} day(s){r.half_day && ` · ${r.half_session} half`}</span>
              <span className="right"><Chip status={r.status} /></span>
            </div>
          </div>
        )) : <Empty>No one on leave</Empty>}
      </div>
    </div>
  );
}
