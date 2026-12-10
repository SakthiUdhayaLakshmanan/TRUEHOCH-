// Sends email notifications for leave / comp-off requests based on their current status.
// Called by the app (fire-and-forget) right after a request is submitted, decided or cancelled.
import { adminClient, getCaller, sendMail, mailLayout, appUrl, esc, send } from './_lib.js';

const fmt = d => (d ? d.split('-').reverse().join('/') : '');

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!process.env.RESEND_API_KEY) return send(res, 200, { skipped: 'email not configured' });
  let sb;
  try { sb = adminClient(); } catch (e) { return send(res, 500, { error: e.message }); }
  const me = await getCaller(req, sb);
  if (!me) return send(res, 401, { error: 'Not signed in' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const isLeave = body.kind !== 'comp_off';
  const table = isLeave ? 'leave_requests' : 'comp_off_requests';
  const { data: r } = await sb.from(table).select('*').eq('id', body.id).single();
  if (!r) return send(res, 404, { error: 'Request not found' });

  const { data: emp } = await sb.from('profiles').select('*').eq('id', r.employee_id).single();
  const { data: mgr } = emp?.manager_id
    ? await sb.from('profiles').select('*').eq('id', emp.manager_id).single()
    : { data: null };
  // only people involved in the request may trigger its emails
  if (!(me.id === emp.id || me.id === mgr?.id || me.role === 'hr')) return send(res, 403, { error: 'Not allowed' });

  const { data: hrs } = await sb.from('profiles').select('email').eq('role', 'hr').eq('is_active', true);
  const { data: settings } = await sb.from('settings').select('hr_email').eq('id', 1).single();
  const hrEmails = [...(hrs || []).map(h => h.email), settings?.hr_email].filter(e => e && e !== emp.email);

  let typeName = 'Comp-Off';
  if (isLeave) {
    const { data: t } = await sb.from('leave_types').select('name').eq('id', r.leave_type_id).single();
    typeName = t?.name || 'Leave';
  }
  const what = isLeave
    ? `${typeName}: ${fmt(r.from_date)}${r.to_date !== r.from_date ? ' – ' + fmt(r.to_date) : ''} (${r.days} day${r.days == 1 ? '' : 's'}${r.half_day ? ', ' + r.half_session + ' half' : ''})`
    : `Comp-Off for working on ${fmt(r.work_date)} (${r.days} day)`;
  const details = `<table style="border-collapse:collapse;font-size:14px">
    <tr><td style="color:#64748b;padding:3px 12px 3px 0">Employee</td><td><b>${esc(emp.full_name)}</b>${emp.emp_code ? ' (' + esc(emp.emp_code) + ')' : ''}</td></tr>
    <tr><td style="color:#64748b;padding:3px 12px 3px 0">Request</td><td>${esc(what)}</td></tr>
    <tr><td style="color:#64748b;padding:3px 12px 3px 0">Reason</td><td>${esc(r.reason)}</td></tr>
    ${r.manager_remarks ? `<tr><td style="color:#64748b;padding:3px 12px 3px 0">Manager remarks</td><td>${esc(r.manager_remarks)}</td></tr>` : ''}
    ${r.hr_remarks ? `<tr><td style="color:#64748b;padding:3px 12px 3px 0">HR remarks</td><td>${esc(r.hr_remarks)}</td></tr>` : ''}
  </table>`;
  const base = appUrl(req);
  const approvals = { label: 'Review request', url: `${base}/approvals` };
  const mine = { label: 'View my requests', url: `${base}${isLeave ? '/leave' : '/comp-off'}` };
  const label = isLeave ? 'Leave' : 'Comp-off';
  const jobs = [];

  switch (r.status) {
    case 'pending_manager':
      if (mgr) jobs.push({ to: mgr.email, subject: `${label} request from ${emp.full_name} needs your approval`, html: mailLayout(`${label} request awaiting your approval`, details, approvals) });
      break;
    case 'pending_hr':
      jobs.push({ to: hrEmails, subject: `${label} request from ${emp.full_name} – HR approval needed`, html: mailLayout(`${label} request awaiting HR approval`, (r.manager_at ? `<p>Approved by manager ${esc(mgr?.full_name || '')}.</p>` : '') + details, approvals) });
      if (r.manager_at) jobs.push({ to: emp.email, subject: `Your ${label.toLowerCase()} request was approved by your manager`, html: mailLayout('Approved by your manager – awaiting HR', details, mine) });
      break;
    case 'approved':
    case 'rejected': {
      const word = r.status === 'approved' ? 'approved' : 'rejected';
      jobs.push({ to: emp.email, subject: `Your ${label.toLowerCase()} request was ${word}`, html: mailLayout(`${label} request ${word}`, details, mine) });
      if (mgr && mgr.id !== me.id) jobs.push({ to: mgr.email, subject: `${label} of ${emp.full_name} was ${word}`, html: mailLayout(`${label} request ${word}`, details) });
      break;
    }
    case 'cancelled':
      jobs.push({ to: [mgr?.email, ...hrEmails].filter(e => e && e !== me.email), subject: `${label} request cancelled – ${emp.full_name}`, html: mailLayout(`${label} request cancelled`, details) });
      break;
  }
  const out = await Promise.all(jobs.map(sendMail));
  return send(res, 200, { sent: out.filter(o => o.ok).length });
}
