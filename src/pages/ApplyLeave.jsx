import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../AppContext';
import { rpc, notify } from '../lib/supabase';
import { fetchBalances, fetchMyRequests, dayLeaveClass } from '../lib/data';
import { Empty, Loading, MonthGrid, useLoad, useMonth } from '../components/ui';
import { countLeave, fmt, fmtLong, fyLabel, fyOf, isPending, num, todayISO } from '../lib/util';
import { AlertTriangle } from 'lucide-react';

export default function ApplyLeave() {
  const { me, types, holidays, weeklyOff, byId, toast } = useApp();
  const nav = useNavigate();
  const today = todayISO();
  const [ym, navMonth] = useMonth();
  const [f, setF] = useState({ type: '', from: '', to: '', half: false, session: 'first', reason: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = patch => { setErr(''); setF(x => ({ ...x, ...patch })); };

  const fy = fyOf(f.from || today);
  const bal = useLoad(() => fetchBalances(fy, me.id), [fy, me.id]);
  const reqs = useLoad(() => fetchMyRequests(me.id), [me.id]);
  const hmap = useMemo(() => new Map(holidays.map(h => [h.date, h.name])), [holidays]);

  const type = types.find(t => t.id === f.type);
  const b = (bal.data || []).find(x => x.leave_type_id === f.type);
  const avail = b ? num(b.balance - b.pending) : 0;
  const halfOk = type?.allow_half_day && f.from && f.from === f.to;
  const calc = countLeave(f.from, f.to, holidays, weeklyOff, f.half && halfOk);
  const active = (reqs.data || []).filter(r => r.status === 'approved' || isPending(r.status));
  const overlap = f.from && active.find(r => r.from_date <= f.to && r.to_date >= f.from && !(f.half && r.half_day && r.half_session !== f.session));

  const problems = [];
  if (f.from && f.to) {
    if (fyOf(f.from) !== fyOf(f.to)) problems.push('Leave cannot cross 31 March – apply separately for each financial year.');
    if (calc.days === 0) problems.push('These dates are all weekly offs / holidays – no leave needed.');
    if (overlap) problems.push(`You already have a request on these dates (${fmt(overlap.from_date)} – ${fmt(overlap.to_date)}).`);
    if (type && !type.unlimited && calc.days > avail) problems.push(`Exceeds your ${type.name} balance (${avail} available). Apply the extra days as Loss of Pay.`);
  }

  function pick(k) {
    if (!f.from || f.to !== f.from || k < f.from) set({ from: k, to: k });
    else set({ to: k, half: false });
  }
  function setDate(which, v) {
    const n = { ...f, [which]: v };
    if (!n.to || n.to < n.from) n.to = n.from;
    if (!n.from) n.from = n.to;
    if (n.from !== n.to) n.half = false;
    set(n);
  }

  async function submit(e) {
    e.preventDefault();
    if (!f.type) return setErr('Choose a leave type');
    if (!f.from) return setErr('Select your leave dates on the calendar');
    if (!f.reason.trim()) return setErr('Please enter a reason');
    if (problems.length) return setErr(problems[0]);
    setBusy(true);
    try {
      const id = await rpc('apply_leave', { p_type: f.type, p_from: f.from, p_to: f.to, p_half: !!(f.half && halfOk), p_session: f.half && halfOk ? f.session : null, p_reason: f.reason.trim() });
      notify('leave', id);
      toast('Leave request submitted');
      nav('/leave');
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }

  if (!types.length) return <div className="card"><Empty>HR has not set up any leave types yet.</Empty></div>;

  return (
    <div className="card">
      <div className="two">
        <div>
          <MonthGrid year={ym.y} month={ym.m} onNav={navMonth} renderDay={k => {
            const h = hmap.get(k), off = weeklyOff.includes(new Date(k + 'T00:00:00Z').getUTCDay());
            const lv = dayLeaveClass(active, k);
            const sel = f.from && k >= f.from && k <= f.to;
            return {
              cls: [h || off ? 'off' : '', lv?.cls, sel ? 'pk' : '', k === today ? 'today' : ''].join(' '),
              onClick: () => pick(k),
              body: <>{h ? <div className="sm">{h}</div> : off ? <div className="sm">Weekly off</div> : null}{lv && <div className="sm">{lv.r.status === 'approved' ? 'On leave' : 'Pending'}</div>}</>,
            };
          }} />
          <div className="legend">
            <span><i style={{ background: '#dc262640' }} />Holiday / weekly off</span>
            <span><i style={{ background: '#16a34a60' }} />Approved</span>
            <span><i style={{ background: '#facc15aa' }} />Pending</span>
            <span><i style={{ background: 'var(--pr)' }} />Selected</span>
          </div>
          <p className="sm">Click a start date, then an end date. Weekly offs and holidays are not counted.</p>
        </div>

        <form onSubmit={submit}>
          {err && <div className="alert err">{err}</div>}
          <div className="field">
            <label>Leave type</label>
            <select value={f.type} onChange={e => set({ type: e.target.value, half: false })}>
              <option value="">Select leave type…</option>
              {types.map(t => {
                const bb = (bal.data || []).find(x => x.leave_type_id === t.id);
                return <option key={t.id} value={t.id}>{t.name} {t.unlimited ? '(no limit)' : bb ? `(${num(bb.balance - bb.pending)} available)` : ''}</option>;
              })}
            </select>
          </div>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <div className="field" style={{ flex: 1 }}><label>From</label><input type="date" value={f.from} onChange={e => setDate('from', e.target.value)} /></div>
            <div className="field" style={{ flex: 1 }}><label>To</label><input type="date" value={f.to} min={f.from} onChange={e => setDate('to', e.target.value)} /></div>
          </div>
          {halfOk && (
            <div className="field">
              <label className="ck"><input type="checkbox" checked={f.half} onChange={e => set({ half: e.target.checked })} /> Half day</label>
              {f.half && (
                <div className="row" style={{ marginTop: 6 }}>
                  <label className="ck"><input type="radio" name="ses" checked={f.session === 'first'} onChange={() => set({ session: 'first' })} /> First half</label>
                  <label className="ck"><input type="radio" name="ses" checked={f.session === 'second'} onChange={() => set({ session: 'second' })} /> Second half</label>
                </div>
              )}
            </div>
          )}
          <div className="field"><label>Reason</label><textarea rows={3} value={f.reason} onChange={e => set({ reason: e.target.value })} placeholder="Reason for leave" maxLength={500} /></div>

          {f.from && (
            <div className="card" style={{ padding: 12, marginBottom: 12, background: 'var(--hd)', border: 0 }}>
              <div><b style={{ fontSize: 20 }}>{calc.days}</b> leave day{calc.days === 1 ? '' : 's'} <span className="sm">({calc.cal} calendar day{calc.cal === 1 ? '' : 's'} · {fmtLong(f.from)}{f.to !== f.from ? ' – ' + fmtLong(f.to) : ''})</span></div>
              {calc.skip.length > 0 && <div className="sm">Not counted: {calc.skip.map(x => `${fmt(x[0]).slice(0, 5)} ${x[1]}`).join(', ')}</div>}
              {type && !type.unlimited && <div className="sm">Balance after this request: <b>{num(avail - calc.days)}</b> (FY {fyLabel(fy)})</div>}
              {problems.map(p => <div key={p} style={{ color: 'var(--am)', fontSize: 13, marginTop: 4 }}><AlertTriangle size={14} className="i" /> {p}</div>)}
            </div>
          )}

          <button className="b-gr" style={{ width: '100%' }} disabled={busy}>{busy ? 'Submitting…' : 'Submit request'}</button>
          <p className="sm">Approval: {byId[me.manager_id]?.is_active ? <>{byId[me.manager_id].full_name} (manager) → HR</> : 'HR'}</p>

          {bal.loading ? <Loading /> : (
            <div className="sm" style={{ marginTop: 10 }}>
              <b>Your balances (FY {fyLabel(fy)}):</b>{' '}
              {types.map(t => { const bb = (bal.data || []).find(x => x.leave_type_id === t.id); return `${t.code} ${t.unlimited ? '∞' : bb ? num(bb.balance - bb.pending) : 0}`; }).join(' · ')}
              {' · '}<Link to="/leave">details</Link>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
