import { Link } from 'react-router-dom';
import { useApp } from '../AppContext';
import { supabase, must } from '../lib/supabase';
import { fetchBalances, fetchCalendar } from '../lib/data';
import { Chip, Empty, Loading, Person, Stat, TypeTag, useLoad } from '../components/ui';
import { currentFY, fmt, fmtDay, fmtLong, fyLabel, isPending, num, todayISO, toDate } from '../lib/util';
import AttendanceWidget from '../components/AttendanceWidget';
import { Wallet, CalendarCheck, Users, Hourglass, TreePalm, PartyPopper, Cake } from 'lucide-react';

export default function Dashboard() {
  const { me, types, typeById, holidays, people, byId, isHR, isManager, settings } = useApp();
  const fy = currentFY(), today = todayISO();

  const bal = useLoad(() => fetchBalances(fy, me.id), [me.id]);
  const onLeave = useLoad(() => fetchCalendar(today, today), []);
  const mine = useLoad(() => supabase.from('leave_requests').select('*').eq('employee_id', me.id)
    .order('created_at', { ascending: false }).limit(5).then(must), [me.id]);
  const pend = useLoad(async () => {
    if (!isHR && !isManager) return 0;
    const q = t => supabase.from(t).select('id', { count: 'exact', head: true }).in('status', ['pending_manager', 'pending_hr']).neq('employee_id', me.id);
    const [a, b] = await Promise.all([q('leave_requests'), q('comp_off_requests')]);
    return (a.count || 0) + (b.count || 0);
  }, [isHR, isManager]);

  const upcoming = holidays.filter(h => h.date >= today).slice(0, 5);
  const month = today.slice(5, 7);
  const bdays = people.filter(p => p.is_active && p.date_of_birth?.slice(5, 7) === month)
    .sort((a, b) => a.date_of_birth.slice(8) < b.date_of_birth.slice(8) ? -1 : 1);
  const annivs = people.filter(p => p.is_active && p.date_of_joining?.slice(5, 7) === month && p.date_of_joining.slice(0, 4) < today.slice(0, 4));
  const approvedToday = (onLeave.data || []).filter(r => r.status === 'approved');
  const hello = (() => { const h = +new Date().toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })();

  return (
    <>
      <div className="banner">
        <div>
          <h2>{hello}, {me.full_name.split(' ')[0]}!</h2>
          <p>{toDate(today).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} · {settings.company_name}</p>
        </div>
      </div>

      {isHR && (
        <div className="cards">
          <Stat icon={<Users size={22} />} value={people.filter(p => p.is_active).length} label="Active employees" />
          <Stat icon={<Hourglass size={22} />} color="#d97706" value={pend.data ?? '…'} label="Pending approvals" />
          <Stat icon={<TreePalm size={22} />} color="#16a34a" value={approvedToday.length} label="On leave today" />
          <Stat icon={<PartyPopper size={22} />} color="#dc2626" value={upcoming[0] ? fmt(upcoming[0].date) : '-'} label={upcoming[0] ? `Next holiday · ${upcoming[0].name}` : 'No upcoming holidays'} />
        </div>
      )}

      {!isHR && <div className="sec">
        <div className="sec-h"><h3>My leave balance · FY {fyLabel(fy)}</h3><Link to="/leave" className="sm">View details →</Link></div>
        {bal.loading ? <Loading /> : types.length === 0 ? (
          <div className="card"><Empty>{isHR ? <>No leave types yet. <Link to="/admin/leave-types">Set up leave types</Link> to get started.</> : 'HR has not set up leave types yet.'}</Empty></div>
        ) : (
          <div className="cards">
            {types.flatMap(t => {
              const b = (bal.data || []).find(x => x.leave_type_id === t.id);
              const avail = b ? num(b.balance - b.pending) : 0;
              const pre = types.length > 1 ? t.name + ' · ' : '';
              return [
                <Stat key={t.id + 'b'} icon={<Wallet size={22} />} color={avail < 0 ? '#dc2626' : '#16a34a'} value={t.unlimited ? '∞' : avail} label={pre + 'Balance'} />,
                <Stat key={t.id + 't'} icon={<CalendarCheck size={22} />} color={t.color} value={num(b?.used || 0)} label={pre + 'Taken'} />,
              ];
            })}
          </div>
        )}
      </div>}

      <div className="two">
        <div>
          <div className="card sec">
            <div className="sec-h"><h3><TreePalm size={16} className="i" /> On leave today</h3><Link to="/calendar" className="sm">Leave calendar →</Link></div>
            {onLeave.loading ? <Loading /> : approvedToday.length ? (
              <div className="tw"><table className="fixed"><thead><tr><th style={{ width: '48%' }}>Employee</th><th style={{ width: '20%' }}>Type</th><th>Dates</th></tr></thead><tbody>
                {approvedToday.map(r => (
                  <tr key={r.id}>
                    <td><Person person={byId[r.employee_id]} sub={byId[r.employee_id]?.designation} /></td>
                    <td><TypeTag type={typeById[r.leave_type_id]} /></td>
                    <td className="sm">{r.half_day ? `Half day (${r.half_session})` : `${fmt(r.from_date)} – ${fmt(r.to_date)}`}</td>
                  </tr>
                ))}
              </tbody></table></div>
            ) : <Empty>Everyone is available today</Empty>}
          </div>

          {!isHR && <div className="card sec">
            <div className="sec-h"><h3>My recent requests</h3><Link to="/leave" className="sm">All requests →</Link></div>
            {mine.loading ? <Loading /> : (mine.data || []).length ? (
              <div className="tw"><table className="fixed"><thead><tr><th style={{ width: '22%' }}>Type</th><th>Dates</th><th style={{ width: '20%' }}>Days</th><th style={{ width: '26%' }}>Status</th></tr></thead><tbody>
                {mine.data.map(r => (
                  <tr key={r.id}>
                    <td><TypeTag type={typeById[r.leave_type_id]} /></td>
                    <td>{fmt(r.from_date)}{r.to_date !== r.from_date && ` – ${fmt(r.to_date)}`}</td>
                    <td>{num(r.days)} day{r.days == 1 ? '' : 's'}</td>
                    <td><Chip status={r.status} /></td>
                  </tr>
                ))}
              </tbody></table></div>
            ) : <Empty>No leave requests yet. <Link to="/apply">Apply for leave</Link></Empty>}
            {(mine.data || []).some(r => isPending(r.status)) && <div className="sm" style={{ marginTop: 8 }}>Pending requests are waiting for {byId[me.manager_id]?.full_name || 'HR'}.</div>}
          </div>}
        </div>

        <div>
          {!isHR && <AttendanceWidget compact />}
          <div className="card sec">
            <h3><PartyPopper size={16} className="i" /> Upcoming holidays</h3>
            {upcoming.length ? upcoming.map(h => (
              <div key={h.date} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--bd)' }}>
                <b style={{ minWidth: 92 }}>{fmtLong(h.date)}</b><span className="sm">{fmtDay(h.date)}</span><span className="right">{h.name}</span>
              </div>
            )) : <Empty>No upcoming holidays</Empty>}
          </div>
          {(bdays.length > 0 || annivs.length > 0) && (
            <div className="card sec">
              <h3><Cake size={16} className="i" /> Celebrations this month</h3>
              {bdays.map(p => <div key={'b' + p.id} style={{ padding: '6px 0' }}><Person person={p} sub={`Birthday · ${fmtLong('2000' + p.date_of_birth.slice(4)).replace(' 2000', '')}`} /></div>)}
              {annivs.map(p => <div key={'a' + p.id} style={{ padding: '6px 0' }}><Person person={p} sub={`${+today.slice(0, 4) - +p.date_of_joining.slice(0, 4)} year work anniversary`} /></div>)}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
