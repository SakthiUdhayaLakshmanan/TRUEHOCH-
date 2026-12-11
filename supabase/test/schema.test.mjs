import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';

const schema = fs.readFileSync(process.argv[2], 'utf8');
const db = new PGlite();
process.on("unhandledRejection", e => { console.log("ERR", e.message, e.position, e.where); process.exit(1); });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok  ', m); } else { fail++; console.log('  FAIL', m); } };

await db.exec(`
create role authenticated; create role anon;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id serial primary key, bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
`);
await db.exec(schema);
await db.exec(`grant usage on schema public to authenticated; grant select on all tables in schema public to authenticated;`);
console.log('schema loaded');

const U = { admin: '00000000-0000-0000-0000-00000000000a', m: '00000000-0000-0000-0000-00000000000b', e: '00000000-0000-0000-0000-00000000000c', f: '00000000-0000-0000-0000-00000000000d' };
for (const [k, id] of Object.entries(U))
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, k + '@th.com', JSON.stringify({ full_name: k.toUpperCase(), must_change_password: true })]);
const roles = (await db.query(`select email, role, must_change_password from profiles order by email`)).rows;
ok(roles.find(r => r.email == 'admin@th.com').role == 'admin' && roles.filter(r => r.role == 'admin').length == 1, 'first user becomes admin, others employees');
ok(roles.every(r => r.must_change_password), 'must_change_password from metadata');
const act = (await db.query(`select email, is_active from profiles order by email`)).rows;
ok(act.find(r => r.email == 'admin@th.com').is_active && act.filter(r => r.is_active).length == 1, 'only first (bootstrap) user is active; others start locked');
// a stray sign-up must see nothing
await db.query(`insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ff', 'stranger@x.com')`);
await db.query(`select set_config('test.uid', '00000000-0000-0000-0000-0000000000ff', false)`);
await db.exec(`set role authenticated`);
ok((await db.query(`select * from profiles`)).rows.length == 0, 'RLS: inactive / stray user cannot read the directory');
ok((await db.query(`select * from leave_types`)).rows.length == 0, 'RLS: inactive user cannot read reference data');
await db.exec(`reset role`);
// admin API activates the accounts it creates
await db.query(`update profiles set is_active = true where email <> 'stranger@x.com'`);

const as = async (who, sql, params = []) => {
  await db.query(`select set_config('test.uid', $1, false)`, [U[who] || '']);
  return db.query(sql, params);
};
const err = async (who, sql, params, frag) => {
  try { await as(who, sql, params); ok(false, 'expected error: ' + frag); }
  catch (e) { ok(e.message.includes(frag), `error "${frag}" -> ${e.message}`); }
};

await db.exec(`
insert into leave_types (code, name, annual_quota, accrual, carry_forward, carry_forward_max, allow_half_day) values
 ('CL','Casual Leave',12,'yearly',false,null,true), ('EL','Earned Leave',15,'monthly',true,30,false);
insert into leave_types (code, name, is_comp_off) values ('CO','Comp Off',true);
insert into leave_types (code, name, unlimited, is_paid) values ('LOP','Loss of Pay',true,false);
insert into holidays values ('2026-12-25','Christmas');`);
const T = Object.fromEntries((await db.query(`select code, id from leave_types`)).rows.map(r => [r.code, r.id]));
const today = (await db.query(`select today_local()::text t, fy_of(today_local()) fy`)).rows[0];
console.log('today', today);

// entitlement unit checks
const ent = async (q, a, doj, fy, asof) => +(await db.query(`select entitlement($1,$2,$3,$4,$5) v`, [q, a, doj, fy, asof])).rows[0].v;
ok(await ent(12, 'yearly', null, 2026, '2026-12-10') == 12, 'yearly full quota');
ok(await ent(12, 'yearly', '2026-10-15', 2026, '2026-12-10') == 6, 'yearly pro-rata for Oct joiner = 6');
ok(await ent(15, 'monthly', null, 2026, '2026-12-10') == 11, 'monthly Apr-Dec 15/12*9=11.25 -> 11');
ok(await ent(15, 'monthly', null, 2025, '2026-12-10') == 15, 'monthly past FY = full');
ok(await ent(12, 'yearly', '2027-05-01', 2026, '2026-12-10') == 0, 'joins after FY = 0');

ok(+(await db.query(`select count_leave_days('2026-12-21','2026-12-27') n`)).rows[0].n == 4, 'Mon-Sun week with Christmas = 4 days');

// apply & approve
const id1 = (await as('e', `select apply_leave($1,'2026-12-21','2026-12-25',false,null,'Trip') id`, [T.CL])).rows[0].id;
let r = (await db.query(`select * from leave_requests where id=$1`, [id1])).rows[0];
ok(r.status == 'pending' && +r.days == 4 && r.fy == 2026, 'apply -> pending, 4 days');
await err('e', `select apply_leave($1,'2026-12-24','2026-12-24',false,null,'x')`, [T.CL], 'already have a leave');
await err('e', `select apply_leave($1,'2026-12-26','2026-12-27',false,null,'x')`, [T.CL], 'all weekly offs');
await err('e', `select apply_leave($1,'2027-03-31','2027-04-01',false,null,'x')`, [T.CL], 'cannot cross 31 March');
await err('e', `select apply_leave($1,'2027-01-04','2027-01-04',true,'first','x')`, [T.EL], 'does not allow half-day');
await err('e', `select apply_leave($1,'2027-01-04','2027-01-04',false,null,'  ')`, [T.CL], 'enter a reason');
await err('e', `select decide_leave($1,true,'')`, [id1], 'Only an admin');
await err('f', `select decide_leave($1,true,'')`, [id1], 'Only an admin');
await err('m', `select decide_leave($1,true,'')`, [id1], 'Only an admin');
ok((await as('admin', `select decide_leave($1,true,'fine') s`, [id1])).rows[0].s == 'approved', 'admin approve -> approved (one step)');
await err('admin', `select decide_leave($1,true,'')`, [id1], 'already been processed');
await err('admin', `select apply_leave($1,'2027-03-01','2027-03-01',false,null,'x')`, [T.CL], 'Admins cannot apply');
await err('admin', `select request_comp_off('2026-12-05',1,'x')`, [], 'Admins cannot request');

let b = (await as('e', `select * from leave_balances(2026, $1) where leave_type_id=$2`, [U.e, T.CL])).rows[0];
ok(+b.entitled == 12 && +b.used == 4 && +b.balance == 8, `CL balance 12-4=8 (${b.balance})`);

// half days
await as('e', `select apply_leave($1,'2026-12-28','2026-12-28',true,'first','Doc')`, [T.CL]);
await as('e', `select apply_leave($1,'2026-12-28','2026-12-28',true,'second','Doc')`, [T.CL]);
await err('e', `select apply_leave($1,'2026-12-28','2026-12-28',true,'first','Doc')`, [T.CL], 'already have a leave');
b = (await as('e', `select * from leave_balances(2026, $1) where leave_type_id=$2`, [U.e, T.CL])).rows[0];
ok(+b.pending == 1, 'two half days pending = 1');
await err('e', `select apply_leave($1,'2027-01-04','2027-01-29',false,null,'Long')`, [T.CL], 'Insufficient Casual Leave balance');
const lop = (await as('e', `select apply_leave($1,'2027-01-04','2027-01-29',false,null,'Long') id`, [T.LOP])).rows[0].id;
ok(!!lop, 'LOP has no balance limit');

// reject by admin
const idf = (await as('f', `select apply_leave($1,'2027-01-05','2027-01-05',false,null,'x') id`, [T.CL])).rows[0].id;
ok((await db.query(`select status from leave_requests where id=$1`, [idf])).rows[0].status == 'pending', 'new request is pending');
ok((await as('admin', `select decide_leave($1,false,'no') s`, [lop])).rows[0].s == 'rejected', 'admin can reject');

// cancel
const idc = (await as('e', `select apply_leave($1,'2027-02-01','2027-02-01',false,null,'x') id`, [T.CL])).rows[0].id;
await err('f', `select cancel_leave($1)`, [idc], 'Not allowed');
await as('e', `select cancel_leave($1)`, [idc]);
ok((await db.query(`select status from leave_requests where id=$1`, [idc])).rows[0].status == 'cancelled', 'employee cancels pending');

// comp-off
await err('e', `select request_comp_off('2026-12-07',1,'x')`, [], 'weekly off or holiday');
await err('e', `select request_comp_off('2027-01-02',1,'x')`, [], 'today or earlier');
const co = (await as('e', `select request_comp_off('2026-12-05',1,'Release') id`)).rows[0].id;
await err('m', `select decide_comp_off($1,true,'')`, [co], 'Only an admin');
ok((await as('admin', `select decide_comp_off($1,true,'') s`, [co])).rows[0].s == 'approved', 'comp-off approved');
b = (await as('e', `select * from leave_balances(2026, $1) where leave_type_id=$2`, [U.e, T.CO])).rows[0];
ok(+b.balance == 1, 'comp-off balance credited 1');

// calendar visibility
const calF = (await as('f', `select * from leave_calendar('2026-12-01','2027-01-31')`)).rows;
ok(calF.every(x => x.status == 'approved' || x.employee_id == U.f), 'colleague sees only approved leave of others');
const calM = (await as('m', `select * from leave_calendar('2026-12-01','2027-01-31')`)).rows;
ok(!calM.some(x => x.status == 'pending' && x.employee_id != U.m), 'employee does not see colleagues pending requests');
const calA = (await as('admin', `select * from leave_calendar('2026-12-01','2027-01-31')`)).rows;
ok(calA.some(x => x.status == 'pending'), 'admin sees pending requests');

// balances visibility
ok((await as('f', `select * from leave_balances(2026)`)).rows.every(x => x.employee_id == U.f), 'employee sees own balances only');
ok(new Set((await as('m', `select * from leave_balances(2026)`)).rows.map(x => x.employee_id)).size == 1, 'employee sees only self');
ok(new Set((await as('admin', `select * from leave_balances(2026)`)).rows.map(x => x.employee_id)).size == 5, 'admin sees all (incl. inactive)');

// year end
await err('e', `select close_fy(2026)`, [], 'Only an admin');
await db.query(`insert into leave_ledger (employee_id, leave_type_id, fy, kind, days) values ($1,$2,2026,'opening',25)`, [U.e, T.EL]);
const n = (await as('admin', `select close_fy(2026) n`)).rows[0].n;
const cf = (await db.query(`select days from leave_ledger where fy=2027 and kind='carry_forward' and employee_id=$1`, [U.e])).rows;
ok(n == 3 && cf.length == 1 && +cf[0].days == 30, `carry forward capped at 30 (rows=${n}, e=${cf[0]?.days})`);
await as('admin', `select close_fy(2026)`);
ok((await db.query(`select count(*)::int c from leave_ledger where fy=2027 and kind='carry_forward'`)).rows[0].c == 3, 'close_fy re-run is idempotent');

// attendance
await as('e', `select check_in()`);
await err('e', `select check_in()`, [], 'already checked in');
await err('f', `select check_out()`, [], 'check in first');
const a = (await as('e', `select (check_out()).*`)).rows[0];
ok(a.check_in && a.check_out, 'check in / out recorded');

// RLS as authenticated role
await db.query(`select set_config('test.uid', $1, false)`, [U.f]);
await db.exec(`set role authenticated`);
const vis = (await db.query(`select employee_id from leave_requests`)).rows;
ok(vis.length > 0 && vis.every(x => x.employee_id == U.f), 'RLS: employee reads only own requests');
ok((await db.query(`select * from attendance`)).rows.length == 0, 'RLS: cannot read others attendance');
await db.query(`select set_config('test.uid', $1, false)`, [U.admin]);
ok((await db.query(`select distinct employee_id from leave_requests`)).rows.length > 1, 'RLS: admin reads everyone\'s requests');
await db.exec(`reset role`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
