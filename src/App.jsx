import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useApp } from './AppContext';
import { supabase } from './lib/supabase';
import { Avatar, Loading, ThemeToggle } from './components/ui';
import { Login, ForgotPassword, SetPassword } from './pages/Auth';
import Dashboard from './pages/Dashboard';
import ApplyLeave from './pages/ApplyLeave';
import MyLeave from './pages/MyLeave';
import CompOff from './pages/CompOff';
import Attendance from './pages/Attendance';
import Approvals from './pages/Approvals';
import LeaveCalendar from './pages/LeaveCalendar';
import Directory from './pages/Directory';
import EmployeeProfile from './pages/EmployeeProfile';
import MyProfile from './pages/MyProfile';
import Reports from './pages/Reports';
import Employees from './pages/admin/Employees';
import LeaveTypes from './pages/admin/LeaveTypes';
import Holidays from './pages/admin/Holidays';
import Balances from './pages/admin/Balances';
import AttendanceAdmin from './pages/admin/AttendanceAdmin';
import Settings from './pages/admin/Settings';
import { Home, FilePen, FolderOpen, Repeat, Timer, CalendarDays, Users, CheckCircle2, BarChart3, UserCog, Scale, CalendarCheck, Tag, PartyPopper, Cog, Menu } from 'lucide-react';

const TITLES = {
  '/': 'Dashboard', '/apply': 'Apply Leave', '/leave': 'My Leave', '/comp-off': 'Comp-Off', '/attendance': 'Attendance',
  '/approvals': 'Approvals', '/calendar': 'Leave Calendar', '/directory': 'Employee Directory', '/profile': 'My Profile',
  '/reports': 'Reports', '/admin/employees': 'Manage Employees', '/admin/leave-types': 'Leave Types',
  '/admin/holidays': 'Holidays', '/admin/balances': 'Balances & Year-End', '/admin/attendance': 'Attendance Register',
  '/admin/settings': 'Settings',
};

function usePendingCount() {
  const { me, isHR, isManager } = useApp();
  const [n, setN] = useState(0);
  const loc = useLocation();
  useEffect(() => {
    if (!me || (!isHR && !isManager)) return;
    let alive = true;
    (async () => {
      const q = t => supabase.from(t).select('id,employee_id,status').in('status', ['pending_manager', 'pending_hr']).neq('employee_id', me.id);
      const [a, b] = await Promise.all([q('leave_requests'), q('comp_off_requests')]);
      if (!alive) return;
      setN([...(a.data || []), ...(b.data || [])].length);
    })();
    return () => { alive = false; };
  }, [me, isHR, isManager, loc.pathname]);
  return n;
}

function Shell() {
  const { me, isHR, isManager } = useApp();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const pending = usePendingCount();
  useEffect(() => setOpen(false), [loc.pathname]);
  const title = TITLES[loc.pathname] || (loc.pathname.startsWith('/directory/') ? 'Employee Profile' : '');
  const L = (to, ico, label, badge) => (
    <NavLink to={to} end={to === '/'}><span className="ico">{ico}</span>{label}{badge ? <span className="badge">{badge}</span> : null}</NavLink>
  );

  return (
    <div className="shell">
      <nav className={`side ${open ? 'open' : ''}`}>
        <div className="side-brand"><img className="logo-l" src="/logo.webp" alt="TRUEHOCH Technologies" /><img className="logo-d" src="/logo-dark.webp" alt="" aria-hidden="true" /><small>HR Portal</small></div>
        {L('/', <Home size={18} />, 'Dashboard')}
        {L('/apply', <FilePen size={18} />, 'Apply Leave')}
        {L('/leave', <FolderOpen size={18} />, 'My Leave')}
        {L('/comp-off', <Repeat size={18} />, 'Comp-Off')}
        {L('/attendance', <Timer size={18} />, 'Attendance')}
        {L('/calendar', <CalendarDays size={18} />, 'Leave Calendar')}
        {L('/directory', <Users size={18} />, 'Directory')}
        {(isHR || isManager) && <div className="grp">Manage</div>}
        {(isHR || isManager) && L('/approvals', <CheckCircle2 size={18} />, 'Approvals', pending)}
        {(isHR || isManager) && L('/reports', <BarChart3 size={18} />, 'Reports')}
        {isHR && <div className="grp">HR Admin</div>}
        {isHR && L('/admin/employees', <UserCog size={18} />, 'Employees')}
        {isHR && L('/admin/balances', <Scale size={18} />, 'Balances & Year-End')}
        {isHR && L('/admin/attendance', <CalendarCheck size={18} />, 'Attendance Register')}
        {isHR && L('/admin/leave-types', <Tag size={18} />, 'Leave Types')}
        {isHR && L('/admin/holidays', <PartyPopper size={18} />, 'Holidays')}
        {isHR && L('/admin/settings', <Cog size={18} />, 'Settings')}
      </nav>
      <div className={`overlay ${open ? 'open' : ''}`} onClick={() => setOpen(false)} />
      <div>
        <header className="top">
          <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Menu"><Menu size={20} /></button>
          <h1>{title}</h1>
          <div className="sp" />
          <NavLink to="/profile" className="userbox">
            <Avatar person={me} />
            <span className="nm">{me.full_name}<small>{isHR ? 'HR Admin' : isManager ? 'Manager' : me.designation || 'Employee'}</small></span>
          </NavLink>
          <ThemeToggle />
          <button className="b-ln b-sm" onClick={() => supabase.auth.signOut()}>Logout</button>
        </header>
        <main>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/apply" element={<ApplyLeave />} />
            <Route path="/leave" element={<MyLeave />} />
            <Route path="/comp-off" element={<CompOff />} />
            <Route path="/attendance" element={<Attendance />} />
            <Route path="/calendar" element={<LeaveCalendar />} />
            <Route path="/directory" element={<Directory />} />
            <Route path="/directory/:id" element={<EmployeeProfile />} />
            <Route path="/profile" element={<MyProfile />} />
            {(isHR || isManager) && <Route path="/approvals" element={<Approvals />} />}
            {(isHR || isManager) && <Route path="/reports" element={<Reports />} />}
            {isHR && <Route path="/admin/employees" element={<Employees />} />}
            {isHR && <Route path="/admin/leave-types" element={<LeaveTypes />} />}
            {isHR && <Route path="/admin/holidays" element={<Holidays />} />}
            {isHR && <Route path="/admin/balances" element={<Balances />} />}
            {isHR && <Route path="/admin/attendance" element={<AttendanceAdmin />} />}
            {isHR && <Route path="/admin/settings" element={<Settings />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const { session, me, ready, recovery, loadError } = useApp();
  const loc = useLocation();

  if (session === undefined) return <div className="auth"><div className="card"><Loading /></div></div>;
  if (!session) {
    if (loc.pathname === '/forgot') return <ForgotPassword />;
    return <Login />;
  }
  if (recovery) return <SetPassword mode="recovery" />;
  if (loadError) return <div className="auth"><div className="card"><div className="alert err">{loadError}</div>
    <p className="sm">Make sure the database schema has been installed (supabase/schema.sql).</p>
    <button className="b-ln" onClick={() => supabase.auth.signOut()}>Logout</button></div></div>;
  if (!ready) return <div className="auth"><div className="card"><Loading /></div></div>;
  if (!me) return <div className="auth"><div className="card"><div className="alert err">Your employee profile was not found. Please contact HR.</div>
    <button className="b-ln" onClick={() => supabase.auth.signOut()}>Logout</button></div></div>;
  if (!me.is_active) return <div className="auth"><div className="card"><div className="alert err">Your account is deactivated. Please contact HR.</div>
    <button className="b-ln" onClick={() => supabase.auth.signOut()}>Logout</button></div></div>;
  if (me.must_change_password) return <SetPassword mode="first" />;
  return <Shell />;
}
