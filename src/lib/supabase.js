import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configured = Boolean(url && key);
export const supabase = configured ? createClient(url, key) : null;

/** Unwrap a Supabase response: return data or throw a readable Error. */
export function must({ data, error }) {
  if (error) throw new Error(error.message || 'Something went wrong');
  return data;
}

/** Call a Postgres function (RPC) and return its result or throw. */
export async function rpc(fn, args) {
  return must(await supabase.rpc(fn, args));
}

/** Call our Vercel serverless API with the user's access token. */
export async function api(path, body) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`/api/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
    body: JSON.stringify(body),
  });
  let json = {};
  try { json = await res.json(); } catch { /* non-JSON (e.g. API not running locally) */ }
  if (!res.ok) throw new Error(json.error || `Server error (${res.status}). Is the API running? Use "npx vercel dev" locally.`);
  return json;
}

/** Fire-and-forget email notification for a request. */
export function notify(kind, id) {
  api('notify', { kind, id }).catch(() => {});
}
