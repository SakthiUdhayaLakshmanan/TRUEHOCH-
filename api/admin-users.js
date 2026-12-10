// HR-only account management: create employee, reset password, activate/deactivate, bulk import.
import { adminClient, getCaller, tempPassword, sendMail, mailLayout, appUrl, esc, send } from './_lib.js';

const PROFILE_FIELDS = ['emp_code', 'full_name', 'role', 'manager_id', 'department', 'designation', 'phone', 'date_of_joining', 'date_of_birth'];
const clean = v => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());

function pickProfile(src) {
  const p = {};
  for (const f of PROFILE_FIELDS) if (f in src) p[f] = clean(src[f]);
  if ('role' in p) {
    const r = (p.role || '').toLowerCase();
    if (r === 'employee' || r === 'hr') p.role = r; else delete p.role;
  }
  if ('full_name' in p && !p.full_name) delete p.full_name;
  return p;
}

async function welcomeMail(req, email, name, password) {
  const url = appUrl(req);
  return sendMail({
    to: email,
    subject: 'Your TRUEHOCH Leave Tracker account',
    html: mailLayout(`Welcome, ${name}!`,
      `<p>An account has been created for you on the TRUEHOCH Leave Tracker.</p>
       <p><b>Login email:</b> ${esc(email)}<br><b>Temporary password:</b> <code style="font-size:16px">${esc(password)}</code></p>
       <p>You will be asked to set your own password when you first log in.</p>`,
      { label: 'Open Leave Tracker', url }),
  });
}

async function createOne(sb, req, row, sendEmail) {
  const email = clean(row.email)?.toLowerCase();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('A valid email is required');
  const full_name = clean(row.full_name);
  if (!full_name) throw new Error('Full name is required');
  const password = clean(row.password) || tempPassword();
  const { data, error } = await sb.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { full_name, emp_code: clean(row.emp_code), must_change_password: true },
  });
  if (error) throw new Error(error.message);
  const id = data.user.id;
  // profiles start inactive (see handle_new_user); accounts created by HR are activated here
  const prof = { ...pickProfile(row), email, is_active: true, must_change_password: true };
  const { error: e2 } = await sb.from('profiles').update(prof).eq('id', id);
  if (e2) throw new Error(e2.message);
  let mailed = false;
  if (sendEmail) mailed = !!(await welcomeMail(req, email, full_name, password)).ok;
  return { id, email, password, mailed };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  let sb;
  try { sb = adminClient(); } catch (e) { return send(res, 500, { error: e.message }); }
  const me = await getCaller(req, sb);
  if (!me || me.role !== 'hr') return send(res, 403, { error: 'Only HR can manage accounts' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  try {
    switch (body.action) {
      case 'create': {
        const r = await createOne(sb, req, body.employee || {}, !!body.send_email);
        return send(res, 200, r);
      }

      case 'reset_password': {
        const { data: p } = await sb.from('profiles').select('id,email,full_name').eq('id', body.user_id).single();
        if (!p) return send(res, 404, { error: 'Employee not found' });
        const password = tempPassword();
        const { error } = await sb.auth.admin.updateUserById(p.id, { password });
        if (error) throw new Error(error.message);
        await sb.from('profiles').update({ must_change_password: true }).eq('id', p.id);
        let mailed = false;
        if (body.send_email) {
          mailed = !!(await sendMail({
            to: p.email, subject: 'Your TRUEHOCH Leave Tracker password was reset',
            html: mailLayout('Password reset',
              `<p>Hi ${esc(p.full_name)}, HR has reset your password.</p><p><b>Temporary password:</b> <code style="font-size:16px">${esc(password)}</code></p><p>Please log in and set a new password.</p>`,
              { label: 'Log in', url: appUrl(req) }),
          })).ok;
        }
        return send(res, 200, { password, mailed });
      }

      case 'set_active': {
        if (body.user_id === me.id) return send(res, 400, { error: 'You cannot deactivate your own account' });
        const active = !!body.active;
        const { error } = await sb.auth.admin.updateUserById(body.user_id, { ban_duration: active ? 'none' : '876000h' });
        if (error) throw new Error(error.message);
        await sb.from('profiles').update({ is_active: active }).eq('id', body.user_id);
        return send(res, 200, { ok: true });
      }

      case 'import': {
        // rows: [{email, full_name, emp_code, role, manager_email, department, designation, phone,
        //         date_of_joining, date_of_birth, balances: {CL: 4, EL: 10}}]
        const rows = Array.isArray(body.rows) ? body.rows.slice(0, 500) : [];
        const fy = parseInt(body.fy, 10);
        const { data: types } = await sb.from('leave_types').select('id,code');
        const typeByCode = Object.fromEntries((types || []).map(t => [t.code.toUpperCase(), t.id]));
        const { data: existing } = await sb.from('profiles').select('id,email');
        const idByEmail = Object.fromEntries((existing || []).map(p => [p.email.toLowerCase(), p.id]));
        const results = [];

        for (const row of rows) {
          const email = clean(row.email)?.toLowerCase();
          try {
            if (!email) throw new Error('Missing email');
            if (idByEmail[email]) {
              const prof = pickProfile(row);
              delete prof.manager_id;
              if (Object.keys(prof).length) {
                const { error } = await sb.from('profiles').update(prof).eq('id', idByEmail[email]);
                if (error) throw new Error(error.message);
              }
              results.push({ email, status: 'updated' });
            } else {
              const r = await createOne(sb, req, { ...row, manager_id: null }, !!body.send_email);
              idByEmail[email] = r.id;
              results.push({ email, status: 'created', password: r.password, mailed: r.mailed });
            }
          } catch (e) {
            results.push({ email: email || '(blank)', status: 'error', error: e.message });
          }
        }

        // second pass: reporting managers + opening balances
        for (const row of rows) {
          const email = clean(row.email)?.toLowerCase();
          const id = idByEmail[email];
          const res0 = results.find(r => r.email === email);
          if (!id || res0?.status === 'error') continue;
          const mEmail = clean(row.manager_email)?.toLowerCase();
          if (mEmail) {
            if (idByEmail[mEmail] && idByEmail[mEmail] !== id) await sb.from('profiles').update({ manager_id: idByEmail[mEmail] }).eq('id', id);
            else res0.warning = `Manager ${mEmail} not found`;
          }
          if (fy && row.balances) {
            for (const [code, val] of Object.entries(row.balances)) {
              const tid = typeByCode[code.toUpperCase()];
              const days = parseFloat(val);
              if (!tid || Number.isNaN(days)) continue;
              await sb.from('leave_ledger').delete().match({ employee_id: id, leave_type_id: tid, fy, kind: 'opening' });
              if (days !== 0) {
                await sb.from('leave_ledger').insert({ employee_id: id, leave_type_id: tid, fy, kind: 'opening', days, note: 'Opening balance (import)', created_by: me.id });
              }
            }
          }
        }
        return send(res, 200, { results });
      }

      default:
        return send(res, 400, { error: 'Unknown action' });
    }
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
}
