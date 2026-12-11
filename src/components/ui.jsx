import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { STATUS, initials, num } from '../lib/util';

export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState(s => ({ ...s, loading: true }));
    Promise.resolve()
      .then(fn)
      .then(data => alive && setState({ loading: false, data, error: '' }))
      .catch(e => alive && setState({ loading: false, data: null, error: e.message }));
    return () => { alive = false; };
  }, [...deps, tick]);
  return { ...state, reload: () => setTick(t => t + 1) };
}

export const Chip = ({ status }) => {
  const s = STATUS[status] || { label: status, cls: '' };
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
};

export const TypeTag = ({ type }) =>
  type ? <span className="tag" style={{ '--c': type.color }}>{type.code}</span> : null;

export function Avatar({ person, size = 32 }) {
  const style = { width: size, height: size, fontSize: size * 0.4 };
  if (person?.photo_url) return <img className="av" style={style} src={person.photo_url} alt="" />;
  return <span className="av" style={style}>{initials(person?.full_name)}</span>;
}

export function Person({ person, sub }) {
  return (
    <span className="person">
      <Avatar person={person} />
      <span><b>{person?.full_name || 'Unknown'}</b>{sub && <small>{sub}</small>}</span>
    </span>
  );
}

export function Modal({ open, title, onClose, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const k = e => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal" onMouseDown={e => e.target === e.currentTarget && onClose?.()}>
      <div className={`card modal-card ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-h"><h3>{title}</h3><button className="x" onClick={onClose} aria-label="Close">×</button></div>
        {children}
      </div>
    </div>
  );
}

export const Loading = ({ text = 'Loading…' }) => <div className="empty"><span className="spin" /> {text}</div>;
export const Empty = ({ children }) => <div className="empty">{children}</div>;
export const ErrorBox = ({ error }) => (error ? <div className="alert err">{error}</div> : null);

export function Field({ label, children, hint }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <div className="sm">{hint}</div>}
    </div>
  );
}

export function Stat({ icon, color = '#0b5ea8', value, label, sub }) {
  return (
    <div className="card ast">
      <div className="ic" style={{ background: color + '22', color }}>{icon}</div>
      <div><div className="n">{value}</div><div className="l">{label}</div>{sub && <div className="sm">{sub}</div>}</div>
    </div>
  );
}

export function BalanceCard({ type, b, compact }) {
  const avail = b ? num(b.balance - b.pending) : 0;
  if (compact) return (
    <div className="card bal bal-mini" style={{ '--c': type.color }}>
      <div className="bal-mini-n">{type.name}</div>
      <div className="bal-mini-v">
        <div><b className={avail < 0 && !type.unlimited ? 'neg' : ''}>{type.unlimited ? '∞' : avail}</b><span>Balance</span></div>
        <div><b>{num(b?.used || 0)}</b><span>Taken</span></div>
      </div>
    </div>
  );
  return (
    <div className="card bal" style={{ '--c': type.color }}>
      <div className="bal-h"><span>{type.name}</span><span className="tag" style={{ '--c': type.color }}>{type.code}</span></div>
      {type.unlimited ? (
        <><div className="bal-n">∞</div><div className="sm">No limit · {num(b?.used || 0)} used this FY</div></>
      ) : (
        <>
          <div className={`bal-n ${avail < 0 ? 'neg' : ''}`}>{avail}</div>
          <div className="sm">available</div>
          <div className="bal-f">
            <span>Credited <b>{num((b?.entitled || 0) + (b?.ledger || 0))}</b></span>
            <span>Used <b>{num(b?.used || 0)}</b></span>
            {b?.pending > 0 && <span>Pending <b>{num(b.pending)}</b></span>}
          </div>
        </>
      )}
    </div>
  );
}

/** Generic month grid. renderDay(iso) -> { cls, body, onClick } */
export function MonthGrid({ year, month, onNav, renderDay, compact }) {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const n = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(<div key={'e' + i} className="blank" />);
  for (let d = 1; d <= n; d++) {
    const k = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const r = renderDay(k) || {};
    cells.push(
      <div key={k} className={`day ${r.cls || ''}`} onClick={r.onClick} title={r.title}>
        <b>{d}</b>{r.body}
      </div>,
    );
  }
  const label = new Date(Date.UTC(year, month, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div className={compact ? 'mg compact' : 'mg'}>
      <div className="ch">
        <button className="b-ln" onClick={() => onNav(-1)} aria-label="Previous month">‹</button>
        <b>{label}</b>
        <button className="b-ln" onClick={() => onNav(1)} aria-label="Next month">›</button>
      </div>
      <div className="grid7">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => <u key={x}>{x}</u>)}
        {cells}
      </div>
    </div>
  );
}

export function useMonth(initial) {
  const now = initial || new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const nav = n => setYm(({ y, m }) => { const d = new Date(Date.UTC(y, m + n, 1)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; });
  return [ym, nav, setYm];
}

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;
const currentTheme = () => document.documentElement.dataset.theme || (systemDark() ? 'dark' : 'light');

export function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => { if (!document.documentElement.dataset.theme) setTheme(systemDark() ? 'dark' : 'light'); };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const flip = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch { /* storage unavailable */ }
    setTheme(next);
  };
  const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  return <button type="button" className="theme-btn" onClick={flip} aria-label={label} title={label}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>;
}
