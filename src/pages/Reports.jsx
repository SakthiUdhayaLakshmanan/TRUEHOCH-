import { useMemo, useState } from 'react';
import { useApp } from '../AppContext';
import { supabase, must } from '../lib/supabase';
import { balanceMap, fetchBalances, splitByMonth } from '../lib/data';
import { downloadExcel } from '../lib/excel';
import { Chip, Empty, Loading, Person, TypeTag, useLoad, useMonth } from '../components/ui';
import { attendanceDays } from './Attendance';
import { STATUS, currentFY, fmt, fmtHours, fyLabel, fyOptions, fyRange, monthLabel, num, ymd } from '../lib/util';

export default function Reports() {
  const [tab, setTab] = useState('bal');
  const T = (k, l) => <button className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>;
  return (
    <>
      <div className="tabs">{T('bal', 'Leave balances')}{T('reg', 'Leave register')}{T('mon', 'Monthly summary')}{T('att', 'Attendance')}</div>
      {tab === 'bal' ? <BalanceReport /> : tab === 'reg' ? <Register /> : tab === 'mon' ? <Monthly /> : <AttendanceReport />}
    </>
  );
}

function useScope() {
  const { me, isHR, activePeople, reports } = useApp();
  const [dept, setDept] = useState('');
  const [q, setQ] = useState('');
  const base = isHR ? activePeople : [me, ...reports.filter(r => r.is_active)];
  const depts = [...new Set(base.map(p => p.department).filter(Boolean))].sort();
  const people = base.filter(p => (!dept || p.department === dept) && (!q || p.full_name.toLowerCase().includes(q.toLowerCase())));
  const filters = <>
    <div><label>Employee</label><input placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} /></div>
    <div><label>Department</label><select value={dept} onChange={e => setDept(e.target.value)}><option value="">All</option>{depts.map(d => <option key={d}>{d}</option>)}</select></div>
  </>;
  return { people, ids: new Set(people.map(p => p.id)), filters };
}

const FySelect = ({ fy, setFy }) => (
  <div className="grow0"><label>Financial year</label><select value={fy} onChange={e => setFy(+e.target.value)}>{fyOptions().map(y => <option key={y} value={y}>FY {fyLabel(y)}</option>)}</select></div>
);

function BalanceReport() {
  const { types } = useApp();
  const [fy, setFy] = useState(currentFY());
  const { people, filters } = useScope();
  const bal = useLoad(() => fetchBalances(fy).then(balanceMap), [fy]);
  const m = bal.data || {};

  function exportX() {
    const rows = people.map(p => {
      const o = { 'Emp code': p.emp_code || '', Employee: p.full_name, Department: p.department || '' };
      for (const t of types) {
        const b = m[p.id]?.[t.id] || {};
        if (t.unlimited) { o[`${t.code} used`] = num(b.used || 0); continue; }
        o[`${t.code} credited`] = num((b.entitled || 0) + (b.ledger || 0));
        o[`${t.code} used`] = num(b.used || 0);
        o[`${t.code} pending`] = num(b.pending || 0);
        o[`${t.code} balance`] = num(b.balance || 0);
      }
      return o;
    });
    downloadExcel(`Leave-Balances-FY${fyLabel(fy)}`, [{ name: 'Balances', rows }]);
  }

  return (
    <div className="card">
      <div className="fb"><FySelect fy={fy} setFy={setFy} />{filters}<div className="grow0"><button className="b-ln" onClick={exportX}>⬇ Excel</button></div></div>
      {bal.loading ? <Loading /> : (
        <div className="tw"><table>
          <thead><tr><th>Employee</th>{types.map(t => <th key={t.id} className="num" title={t.name}>{t.code} <span style={{ textTransform: 'none' }}>{t.unlimited ? 'used' : 'bal / used'}</span></th>)}</tr></thead>
          <tbody>
            {people.map(p => (
              <tr key={p.id}><td><Person person={p} sub={p.emp_code} /></td>
                {types.map(t => { const b = m[p.id]?.[t.id]; return (
                  <td key={t.id} className="num">{t.unlimited ? num(b?.used || 0) : <><b className={b?.balance < 0 ? 'neg' : ''}>{num(b?.balance || 0)}</b> <span className="sm">/ {num(b?.used || 0)}</span></>}</td>
                ); })}
              </tr>
            ))}
            {!people.length && <tr><td colSpan={types.length + 1}><Empty>No employees</Empty></td></tr>}
          </tbody>
        </table></div>
      )}
    </div>
  );
}

function Register() {
  const { byId, types, typeById } = useApp();
  const [range, setRange] = useState(fyRange(currentFY()));
  const [st, setSt] = useState('');
  const [tp, setTp] = useState('');
  const { ids, filters } = useScope();
  const data = useLoad(() => supabase.from('leave_requests').select('*').lte('from_date', range[1]).gte('to_date', range[0]).order('from_date').then(must), [range[0], range[1]]);
  const list = (data.data || []).filter(r => ids.has(r.employee_id) && (!st || r.status === st) && (!tp || r.leave_type_id === tp));

  function exportX() {
    downloadExcel(`Leave-Register-${range[0]}-to-${range[1]}`, [{
      name: 'Register', rows: list.map(r => {
        const p = byId[r.employee_id] || {};
        return { 'Emp code': p.emp_code || '', Employee: p.full_name, Department: p.department || '', 'Leave type': typeById[r.leave_type_id]?.name, From: fmt(r.from_date), To: fmt(r.to_date), Days: +r.days, 'Half day': r.half_day ? r.half_session : '', Reason: r.reason, Status: STATUS[r.status]?.label, Manager: byId[r.manager_id]?.full_name || '', 'Manager remarks': r.manager_remarks || '', HR: byId[r.hr_id]?.full_name || '', 'HR remarks': r.hr_remarks || '', Applied: fmt(r.created_at) };
      }),
    }]);
  }

  return (
    <div className="card">
      <div className="fb">
        <div><label>From</label><input type="date" value={range[0]} onChange={e => setRange([e.target.value, range[1]])} /></div>
        <div><label>To</label><input type="date" value={range[1]} onChange={e => setRange([range[0], e.target.value])} /></div>
        {filters}
        <div><label>Status</label><select value={st} onChange={e => setSt(e.target.value)}><option value="">All</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div><label>Type</label><select value={tp} onChange={e => setTp(e.target.value)}><option value="">All</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        <div className="grow0"><button className="b-ln" onClick={exportX}>⬇ Excel</button></div>
      </div>
      {data.loading ? <Loading /> : (
        <div className="tw"><table>
          <thead><tr><th>Employee</th><th>Type</th><th>From</th><th>To</th><th>Days</th><th>Reason</th><th>Status</th></tr></thead>
          <tbody>
            {list.map(r => (
              <tr key={r.id}><td><Person person={byId[r.employee_id]} sub={byId[r.employee_id]?.department} /></td><td><TypeTag type={typeById[r.leave_type_id]} /></td>
                <td>{fmt(r.from_date)}</td><td>{fmt(r.to_date)}</td><td>{num(r.days)}</td><td className="wrap">{r.reason}</td><td><Chip status={r.status} /></td></tr>
            ))}
            {!list.length && <tr><td colSpan={7}><Empty>No leave in this period</Empty></td></tr>}
          </tbody>
        </table></div>
      )}
      <div className="tfoot">{list.length} request(s) · {num(list.filter(r => r.status === 'approved').reduce((a, r) => a + +r.days, 0))} approved day(s)</div>
    </div>
  );
}

function Monthly() {
  const { types, holidays, weeklyOff } = useApp();
  const [fy, setFy] = useState(currentFY());
  const [tp, setTp] = useState('');
  const { people, filters } = useScope();
  const [a, b] = fyRange(fy);
  const data = useLoad(() => supabase.from('leave_requests').select('*').eq('status', 'approved').eq('fy', fy).then(must), [fy]);
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(fy, 3 + i, 1)); return d.toISOString().slice(0, 7); });
  const hs = useMemo(() => new Set(holidays.map(h => h.date)), [holidays]);
  const grid = useMemo(() => {
    const g = {};
    for (const r of data.data || []) {
      if (tp && r.leave_type_id !== tp) continue;
      const s = splitByMonth(r, hs, weeklyOff);
      const row = (g[r.employee_id] ||= {});
      for (const [k, v] of Object.entries(s)) row[k] = (row[k] || 0) + v;
    }
    return g;
  }, [data.data, tp, hs, weeklyOff]);
  const mLab = k => new Date(k + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });

  function exportX() {
    downloadExcel(`Monthly-Leave-FY${fyLabel(fy)}${tp ? '-' + types.find(t => t.id === tp)?.code : ''}`, [{
      name: 'Monthly', rows: people.map(p => {
        const o = { 'Emp code': p.emp_code || '', Employee: p.full_name, Department: p.department || '' };
        let tot = 0;
        for (const k of months) { const v = grid[p.id]?.[k] || 0; o[mLab(k) + ' ' + k.slice(2, 4)] = v; tot += v; }
        o.Total = tot;
        return o;
      }),
    }]);
  }

  return (
    <div className="card">
      <div className="fb"><FySelect fy={fy} setFy={setFy} />{filters}
        <div><label>Leave type</label><select value={tp} onChange={e => setTp(e.target.value)}><option value="">All types</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        <div className="grow0"><button className="b-ln" onClick={exportX}>⬇ Excel</button></div></div>
      <p className="sm">Approved leave days per month ({fmt(a)} – {fmt(b)}). Leave spanning months is split by working day.</p>
      {data.loading ? <Loading /> : (
        <div className="tw"><table>
          <thead><tr><th>Employee</th>{months.map(k => <th key={k} className="num">{mLab(k)}</th>)}<th className="num">Total</th></tr></thead>
          <tbody>
            {people.map(p => { const row = grid[p.id] || {}; const tot = Object.values(row).reduce((x, y) => x + y, 0); return (
              <tr key={p.id}><td><b>{p.full_name}</b></td>{months.map(k => <td key={k} className="num">{row[k] ? num(row[k]) : <span className="mu">·</span>}</td>)}<td className="num"><b>{num(tot)}</b></td></tr>
            ); })}
          </tbody>
        </table></div>
      )}
    </div>
  );
}

function AttendanceReport() {
  const { holidays, weeklyOff } = useApp();
  const [ym, nav] = useMonth();
  const { people, filters } = useScope();
  const from = ymd(ym.y, ym.m, 1), to = ymd(ym.y, ym.m, new Date(Date.UTC(ym.y, ym.m + 1, 0)).getUTCDate());
  const data = useLoad(async () => {
    const [att, lv] = await Promise.all([
      supabase.from('attendance').select('*').gte('work_date', from).lte('work_date', to).then(must),
      supabase.from('leave_requests').select('employee_id,from_date,to_date,half_day,status').eq('status', 'approved').lte('from_date', to).gte('to_date', from).then(must),
    ]);
    return { att, lv };
  }, [from]);

  const rows = useMemo(() => !data.data ? [] : people.map(p => {
    const days = attendanceDays({ y: ym.y, m: ym.m, records: data.data.att.filter(a => a.employee_id === p.id), leaves: data.data.lv.filter(l => l.employee_id === p.id), holidays, weeklyOff, doj: p.date_of_joining });
    return {
      p, days,
      present: days.filter(d => d.rec?.check_in).length,
      leave: days.filter(d => d.status.startsWith('On leave') || d.status.startsWith('Half-day')).length,
      absent: days.filter(d => d.cls === 'neg').length,
      hours: days.reduce((x, d) => x + (d.hours || 0), 0),
    };
  }), [data.data, people, ym.y, ym.m, holidays, weeklyOff]);

  function exportX() {
    downloadExcel(`Attendance-${from.slice(0, 7)}`, [
      { name: 'Summary', rows: rows.map(r => ({ 'Emp code': r.p.emp_code || '', Employee: r.p.full_name, Department: r.p.department || '', Present: r.present, 'On leave': r.leave, 'Absent / not marked': r.absent, 'Total hours': num(r.hours) })) },
      { name: 'Daily', rows: rows.flatMap(r => r.days.map(d => ({ Employee: r.p.full_name, Date: fmt(d.date), 'Check in': d.rec?.check_in ? new Date(d.rec.check_in).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : '', 'Check out': d.rec?.check_out ? new Date(d.rec.check_out).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : '', Hours: d.hours ? num(d.hours) : '', Status: d.status }))) },
    ]);
  }

  return (
    <div className="card">
      <div className="fb">
        <div className="grow0"><label>Month</label><div className="row" style={{ flexWrap: 'nowrap' }}><button className="b-ln" onClick={() => nav(-1)}>‹</button><b style={{ minWidth: 130, textAlign: 'center' }}>{monthLabel(ym.y, ym.m)}</b><button className="b-ln" onClick={() => nav(1)}>›</button></div></div>
        {filters}
        <div className="grow0"><button className="b-ln" onClick={exportX}>⬇ Excel</button></div>
      </div>
      {data.loading ? <Loading /> : (
        <div className="tw"><table>
          <thead><tr><th>Employee</th><th className="num">Present</th><th className="num">On leave</th><th className="num">Absent / not marked</th><th className="num">Total hours</th><th className="num">Avg / day</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.p.id}><td><Person person={r.p} sub={r.p.department} /></td><td className="num">{r.present}</td><td className="num">{r.leave}</td>
              <td className={`num ${r.absent ? 'neg' : ''}`}>{r.absent}</td><td className="num">{fmtHours(r.hours)}</td><td className="num">{r.present ? fmtHours(r.hours / r.present) : '-'}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
