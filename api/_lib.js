// Shared helpers for Vercel serverless functions (files starting with "_" are not routes).
import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

export function adminClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Server is missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Returns the signed-in caller's profile (or null) from the "Authorization: Bearer <jwt>" header.
export async function getCaller(req, sb) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: p } = await sb.from('profiles').select('*').eq('id', data.user.id).single();
  return p && p.is_active ? p : null;
}

export function tempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(10);
  return 'Th@' + Array.from(bytes, b => chars[b % chars.length]).join('');
}

export const appUrl = req =>
  process.env.APP_URL || (req.headers.host ? `https://${req.headers.host}` : '');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc };

export function mailLayout(title, bodyHtml, button) {
  return `<div style="font-family:Segoe UI,Roboto,Arial,sans-serif;background:#f1f6fb;padding:24px">
  <div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
   <div style="background:linear-gradient(120deg,#0b5ea8,#12a37f);color:#fff;padding:18px 22px">
    <div style="font-weight:800;letter-spacing:.5px">TRUEHOCH</div><div style="font-size:12px;opacity:.9">Leave Tracker</div></div>
   <div style="padding:22px;color:#12263f;font-size:15px;line-height:1.5">
    <h2 style="margin:0 0 12px;font-size:18px">${esc(title)}</h2>${bodyHtml}
    ${button ? `<p style="margin:22px 0 0"><a href="${esc(button.url)}" style="background:#0b5ea8;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${esc(button.label)}</a></p>` : ''}
   </div></div>
  <p style="text-align:center;color:#64748b;font-size:12px">This is an automated message from the TRUEHOCH HR portal.</p></div>`;
}

export async function sendMail({ to, subject, html }) {
  const list = [...new Set((Array.isArray(to) ? to : [to]).filter(Boolean))];
  if (!process.env.RESEND_API_KEY || !list.length) return { skipped: true };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM || 'TRUEHOCH HR <onboarding@resend.dev>', to: list, subject, html }),
  });
  if (!r.ok) console.error('Resend error', r.status, await r.text());
  return { ok: r.ok };
}

export function send(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}
