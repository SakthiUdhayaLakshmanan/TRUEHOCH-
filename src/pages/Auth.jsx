import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, rpc } from '../lib/supabase';
import { useApp } from '../AppContext';
import { ThemeToggle } from '../components/ui';

const Brand = () => (
  <>
    <div className="brand-row"><span className="sm">Leave Tracker</span><ThemeToggle /></div>
    <div className="auth-logo"><img className="logo-l" src="/logo.webp" alt="TRUEHOCH Technologies" /><img className="logo-d" src="/logo-dark.webp" alt="" aria-hidden="true" /></div>
  </>
);

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setErr(error.message === 'Invalid login credentials' ? 'Incorrect email or password' : error.message);
  }
  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <Brand />
        <h2>Sign in to your account</h2>
        {err && <div className="alert err">{err}</div>}
        <div className="field"><label>Work email</label><input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required autoFocus /></div>
        <div className="field"><label>Password</label><input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></div>
        <button className="b-pr" style={{ width: '100%' }} disabled={busy}>{busy ? 'Signing in…' : 'Login'}</button>
        <p style={{ textAlign: 'center', marginBottom: 0 }}><Link to="/forgot">Forgot password?</Link></p>
      </form>
    </div>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr(''); setMsg('');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/' });
    setBusy(false);
    if (error) setErr(error.message);
    else setMsg('If an account exists for this email, a password reset link has been sent. Check your inbox.');
  }
  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <Brand />
        <h2>Reset your password</h2>
        {err && <div className="alert err">{err}</div>}
        {msg && <div className="alert ok">{msg}</div>}
        <div className="field"><label>Work email</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoFocus /></div>
        <button className="b-pr" style={{ width: '100%' }} disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        <p className="sm" style={{ textAlign: 'center' }}>You can also ask HR to reset your password.</p>
        <p style={{ textAlign: 'center', marginBottom: 0 }}><Link to="/">Back to login</Link></p>
      </form>
    </div>
  );
}

export function validatePassword(p1, p2) {
  if (p1.length < 8) return 'Password must be at least 8 characters';
  if (!/[A-Za-z]/.test(p1) || !/\d/.test(p1)) return 'Use letters and at least one number';
  if (p1 !== p2) return 'Passwords do not match';
  return '';
}

/** mode: "first" (forced change after HR created the account) | "recovery" (from email link) */
export function SetPassword({ mode }) {
  const { reload, setRecovery, me } = useApp();
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const nav = useNavigate();
  async function submit(e) {
    e.preventDefault();
    const v = validatePassword(p1, p2);
    if (v) return setErr(v);
    setBusy(true); setErr('');
    const { error } = await supabase.auth.updateUser({ password: p1 });
    if (error) { setBusy(false); return setErr(error.message); }
    try { await rpc('password_changed'); } catch { /* ignore */ }
    setRecovery(false);
    await reload();
    setBusy(false);
    nav('/');
  }
  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <Brand />
        <h2>{mode === 'first' ? `Welcome${me ? ', ' + me.full_name.split(' ')[0] : ''}! Set your password` : 'Choose a new password'}</h2>
        {mode === 'first' && <p className="sm">For security, please replace the temporary password HR gave you.</p>}
        {err && <div className="alert err">{err}</div>}
        <div className="field"><label>New password</label><input type="password" autoComplete="new-password" value={p1} onChange={e => setP1(e.target.value)} required autoFocus /></div>
        <div className="field"><label>Confirm new password</label><input type="password" autoComplete="new-password" value={p2} onChange={e => setP2(e.target.value)} required /></div>
        <button className="b-pr" style={{ width: '100%' }} disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
        <p style={{ textAlign: 'center', marginBottom: 0 }}><button type="button" className="b-link" onClick={() => supabase.auth.signOut()}>Logout</button></p>
      </form>
    </div>
  );
}
