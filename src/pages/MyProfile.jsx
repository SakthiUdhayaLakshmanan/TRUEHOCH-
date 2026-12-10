import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../AppContext';
import { supabase, rpc } from '../lib/supabase';
import { Avatar } from '../components/ui';
import { fmtLong } from '../lib/util';
import { validatePassword } from './Auth';

export default function MyProfile() {
  const { me, byId, reload, toast } = useApp();
  const [phone, setPhone] = useState(me.phone || '');
  const [dob, setDob] = useState(me.date_of_birth || '');
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ p1: '', p2: '' });
  const [pwErr, setPwErr] = useState('');

  async function saveInfo(photoUrl = me.photo_url) {
    setBusy(true);
    try { await rpc('update_my_profile', { p_phone: phone, p_dob: dob || null, p_photo_url: photoUrl }); await reload(); toast('Profile updated ✔'); }
    catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  }

  async function upload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast('Please choose an image', 'err');
    if (file.size > 2 * 1024 * 1024) return toast('Image must be under 2 MB', 'err');
    setBusy(true);
    const path = `${me.id}/avatar-${Date.now()}.${file.name.split('.').pop()}`;
    const { error } = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
    if (error) { setBusy(false); return toast(error.message, 'err'); }
    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    await saveInfo(data.publicUrl);
  }

  async function changePw(e) {
    e.preventDefault();
    const v = validatePassword(pw.p1, pw.p2);
    if (v) return setPwErr(v);
    setPwErr('');
    const { error } = await supabase.auth.updateUser({ password: pw.p1 });
    if (error) return setPwErr(error.message);
    setPw({ p1: '', p2: '' });
    toast('Password changed ✔');
  }

  return (
    <div className="half">
      <div className="card">
        <div className="row" style={{ gap: 16, marginBottom: 16 }}>
          <Avatar person={me} size={72} />
          <div>
            <h2 style={{ fontSize: 20 }}>{me.full_name}</h2>
            <div className="mu">{[me.designation, me.department].filter(Boolean).join(' · ')}</div>
            <label className="b-link" style={{ cursor: 'pointer', marginTop: 6, color: 'var(--pr)' }}>
              Change photo<input type="file" accept="image/*" className="hide" onChange={upload} disabled={busy} />
            </label>
          </div>
        </div>
        <div className="kv" style={{ marginBottom: 16 }}>
          <span>Employee code</span><span>{me.emp_code || '-'}</span>
          <span>Email</span><span>{me.email}</span>
          <span>Reporting manager</span><span>{me.manager_id ? <Link to={`/directory/${me.manager_id}`}>{byId[me.manager_id]?.full_name}</Link> : '-'}</span>
          <span>Date of joining</span><span>{fmtLong(me.date_of_joining)}</span>
          <span>Role</span><span>{me.role === 'hr' ? 'HR Admin' : 'Employee'}</span>
        </div>
        <div className="field"><label>Phone</label><input value={phone} onChange={e => setPhone(e.target.value)} /></div>
        <div className="field"><label>Date of birth</label><input type="date" value={dob} onChange={e => setDob(e.target.value)} /></div>
        <button className="b-pr" disabled={busy} onClick={() => saveInfo()}>Save</button>
        <p className="sm">To change your name, department, manager or email, contact HR.</p>
      </div>
      <form className="card" onSubmit={changePw} style={{ alignSelf: 'start' }}>
        <h3 style={{ color: 'var(--pr)', fontSize: 16, marginBottom: 12 }}>Change password</h3>
        {pwErr && <div className="alert err">{pwErr}</div>}
        <div className="field"><label>New password</label><input type="password" autoComplete="new-password" value={pw.p1} onChange={e => setPw({ ...pw, p1: e.target.value })} /></div>
        <div className="field"><label>Confirm new password</label><input type="password" autoComplete="new-password" value={pw.p2} onChange={e => setPw({ ...pw, p2: e.target.value })} /></div>
        <button className="b-pr">Change password</button>
      </form>
    </div>
  );
}
