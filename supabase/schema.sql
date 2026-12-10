-- =====================================================================
--  TRUEHOCH Leave Tracker – Supabase database schema
--  Run this ONCE in Supabase Dashboard → SQL Editor → New query → Run.
--  Financial year (FY) = 1 April → 31 March. FY 2026 = Apr 2026 – Mar 2027.
-- =====================================================================

-- ---------- Types ----------------------------------------------------
create type public.app_role   as enum ('employee', 'hr');
create type public.req_status as enum ('pending_manager', 'pending_hr', 'approved', 'rejected', 'cancelled');
create type public.ledger_kind as enum ('opening', 'carry_forward', 'comp_off', 'adjustment');

-- ---------- Settings (single row) -------------------------------------
create table public.settings (
  id            int primary key default 1 check (id = 1),
  company_name  text  not null default 'TRUEHOCH Technologies',
  weekly_off    int[] not null default '{0,6}',          -- 0 = Sunday … 6 = Saturday
  timezone      text  not null default 'Asia/Kolkata',
  hr_email      text                                      -- optional shared HR mailbox for notifications
);
insert into public.settings default values;

-- ---------- Employees (profiles) --------------------------------------
create table public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  emp_code              text unique,
  full_name             text not null,
  email                 text not null unique,
  role                  public.app_role not null default 'employee',
  manager_id            uuid references public.profiles (id) on delete set null,
  department            text,
  designation           text,
  phone                 text,
  date_of_joining       date,
  date_of_birth         date,
  photo_url             text,
  is_active             boolean not null default true,
  must_change_password  boolean not null default false,
  created_at            timestamptz not null default now(),
  check (manager_id is null or manager_id <> id)
);
create index on public.profiles (manager_id);

-- ---------- Leave types (configured by HR) ----------------------------
create table public.leave_types (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique,                -- e.g. CL, SL, EL, CO, LOP
  name               text not null,
  color              text not null default '#0b5ea8',
  annual_quota       numeric(5,1) check (annual_quota is null or annual_quota >= 0),
  accrual            text not null default 'yearly' check (accrual in ('yearly', 'monthly')),
  unlimited          boolean not null default false,      -- no balance check (e.g. LOP)
  is_paid            boolean not null default true,
  allow_half_day     boolean not null default true,
  carry_forward      boolean not null default false,
  carry_forward_max  numeric(5,1) check (carry_forward_max is null or carry_forward_max >= 0),
  is_comp_off        boolean not null default false,      -- balance comes from approved comp-off requests
  active             boolean not null default true,
  sort_order         int not null default 0,
  created_at         timestamptz not null default now()
);
create unique index leave_types_one_comp_off on public.leave_types (is_comp_off) where is_comp_off;

-- ---------- Holidays --------------------------------------------------
create table public.holidays (
  date  date primary key,
  name  text not null
);

-- ---------- Balance ledger (opening, carry forward, comp-off, adjustments)
create table public.leave_ledger (
  id             bigint generated always as identity primary key,
  employee_id    uuid not null references public.profiles (id) on delete cascade,
  leave_type_id  uuid not null references public.leave_types (id) on delete cascade,
  fy             int  not null,
  kind           public.ledger_kind not null,
  days           numeric(5,1) not null,
  note           text,
  ref_id         bigint,
  created_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now()
);
create index on public.leave_ledger (employee_id, fy);

-- ---------- Leave requests --------------------------------------------
create table public.leave_requests (
  id               bigint generated always as identity primary key,
  employee_id      uuid not null references public.profiles (id) on delete cascade,
  leave_type_id    uuid not null references public.leave_types (id),
  from_date        date not null,
  to_date          date not null,
  half_day         boolean not null default false,
  half_session     text check (half_session in ('first', 'second')),
  days             numeric(5,1) not null,
  fy               int  not null,
  reason           text not null,
  status           public.req_status not null,
  manager_id       uuid references public.profiles (id) on delete set null,
  manager_remarks  text,
  manager_at       timestamptz,
  hr_id            uuid references public.profiles (id) on delete set null,
  hr_remarks       text,
  hr_at            timestamptz,
  cancelled_at     timestamptz,
  created_at       timestamptz not null default now(),
  check (to_date >= from_date)
);
create index on public.leave_requests (employee_id, fy);
create index on public.leave_requests (status);
create index on public.leave_requests (from_date, to_date);

-- ---------- Comp-off requests -----------------------------------------
create table public.comp_off_requests (
  id               bigint generated always as identity primary key,
  employee_id      uuid not null references public.profiles (id) on delete cascade,
  work_date        date not null,
  days             numeric(3,1) not null check (days in (0.5, 1)),
  reason           text not null,
  status           public.req_status not null,
  manager_id       uuid references public.profiles (id) on delete set null,
  manager_remarks  text,
  manager_at       timestamptz,
  hr_id            uuid references public.profiles (id) on delete set null,
  hr_remarks       text,
  hr_at            timestamptz,
  created_at       timestamptz not null default now()
);
create index on public.comp_off_requests (employee_id);
create index on public.comp_off_requests (status);

-- ---------- Attendance (simple check-in / check-out log) --------------
create table public.attendance (
  id           bigint generated always as identity primary key,
  employee_id  uuid not null references public.profiles (id) on delete cascade,
  work_date    date not null,
  check_in     timestamptz,
  check_out    timestamptz,
  note         text,
  unique (employee_id, work_date)
);

-- ---------- Year-end closures -----------------------------------------
create table public.fy_closures (
  fy         int primary key,
  closed_by  uuid references public.profiles (id) on delete set null,
  closed_at  timestamptz not null default now()
);

-- =====================================================================
--  Helper functions
-- =====================================================================
create or replace function public.is_hr() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'hr' and is_active);
$$;

create or replace function public.is_manager_of(emp uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = emp and manager_id = auth.uid());
$$;

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_active);
$$;

create or replace function public.can_view(emp uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active_user() and (emp = auth.uid() or public.is_hr() or public.is_manager_of(emp));
$$;

create or replace function public.fy_of(d date) returns int
language sql immutable as $$
  select case when extract(month from d) >= 4 then extract(year from d)::int
              else extract(year from d)::int - 1 end;
$$;

create or replace function public.today_local() returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone (select timezone from settings where id = 1))::date;
$$;

create or replace function public.is_working_day(d date) returns boolean
language sql stable security definer set search_path = public as $$
  select not (extract(dow from d)::int = any (coalesce((select weekly_off from settings where id = 1), '{}')::int[]))
     and not exists (select 1 from holidays h where h.date = d);
$$;

create or replace function public.count_leave_days(f date, t date) returns numeric
language sql stable security definer set search_path = public as $$
  select count(*)::numeric
  from generate_series(f, t, interval '1 day') g(d)
  where public.is_working_day(g.d::date);
$$;

-- months between two dates, counting month numbers (Apr→Jun = 2)
create or replace function public.month_diff(a date, b date) returns int
language sql immutable as $$
  select ((extract(year from b) * 12 + extract(month from b)) - (extract(year from a) * 12 + extract(month from a)))::int;
$$;

-- Quota credited to an employee for a leave type in a financial year, as of a date.
--   yearly  : full quota on 1 April (pro-rated by month for people who join mid-year)
--   monthly : quota/12 credited at the start of every month (from the joining month)
create or replace function public.entitlement(
  p_quota numeric, p_accrual text, p_doj date, p_fy int, p_as_of date
) returns numeric
language plpgsql immutable as $$
declare
  fy_start date := make_date(p_fy, 4, 1);
  fy_end   date := make_date(p_fy + 1, 3, 31);
  start_m  date;
  months   int;
begin
  if p_quota is null or p_quota = 0 then return 0; end if;
  if p_doj is not null and p_doj > fy_end then return 0; end if;
  start_m := greatest(fy_start, date_trunc('month', coalesce(p_doj, fy_start))::date);
  if p_accrual = 'monthly' then
    if p_as_of < start_m then return 0; end if;
    months := public.month_diff(start_m, least(p_as_of, fy_end)) + 1;
    return (floor(p_quota / 12 * months * 2) / 2)::numeric(6,1);   -- round down to 0.5
  else
    months := 12 - public.month_diff(fy_start, start_m);
    return (round(p_quota * months / 12 * 2) / 2)::numeric(6,1);   -- round to nearest 0.5
  end if;
end $$;

-- =====================================================================
--  New auth user → profile.
--  The very first user becomes an active HR Admin (bootstrap).
--  Everyone else starts INACTIVE: accounts created by HR through the app's server
--  API are activated immediately; accounts made any other way (e.g. a public
--  sign-up) stay locked until HR activates them.
-- =====================================================================
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, emp_code, role, is_active, must_change_password)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    nullif(new.raw_user_meta_data ->> 'emp_code', ''),
    case when exists (select 1 from public.profiles where role = 'hr') then 'employee' else 'hr' end::public.app_role,
    not exists (select 1 from public.profiles),
    coalesce((new.raw_user_meta_data ->> 'must_change_password')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================================
--  Balances
-- =====================================================================
create or replace function public.leave_balances(p_fy int, p_employee uuid default null)
returns table (
  employee_id uuid, leave_type_id uuid,
  entitled numeric, ledger numeric, used numeric, pending numeric, balance numeric
)
language sql stable security definer set search_path = public as $$
  with emps as (
    select p.id, p.date_of_joining from profiles p
    where (p_employee is null or p.id = p_employee) and public.can_view(p.id)
  ), base as (
    select e.id as employee_id, lt.id as leave_type_id,
      case when lt.unlimited or lt.is_comp_off then 0
           else public.entitlement(lt.annual_quota, lt.accrual, e.date_of_joining, p_fy, public.today_local()) end as entitled,
      coalesce((select sum(l.days) from leave_ledger l
                where l.employee_id = e.id and l.leave_type_id = lt.id and l.fy = p_fy), 0) as ledger,
      coalesce((select sum(r.days) from leave_requests r
                where r.employee_id = e.id and r.leave_type_id = lt.id and r.fy = p_fy and r.status = 'approved'), 0) as used,
      coalesce((select sum(r.days) from leave_requests r
                where r.employee_id = e.id and r.leave_type_id = lt.id and r.fy = p_fy
                  and r.status in ('pending_manager', 'pending_hr')), 0) as pending
    from emps e cross join leave_types lt
    where lt.active
  )
  select employee_id, leave_type_id, entitled::numeric(6,1), ledger::numeric(6,1), used::numeric(6,1),
         pending::numeric(6,1), (entitled + ledger - used)::numeric(6,1) as balance
  from base;
$$;

-- =====================================================================
--  Leave workflow
-- =====================================================================
create or replace function public.apply_leave(
  p_type uuid, p_from date, p_to date, p_half boolean, p_session text, p_reason text
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  me     profiles;
  lt     leave_types;
  d      numeric;
  avail  numeric;
  st     req_status;
  new_id bigint;
begin
  select * into me from profiles where id = auth.uid() and is_active;
  if not found then raise exception 'Not allowed'; end if;
  select * into lt from leave_types where id = p_type and active;
  if not found then raise exception 'Please choose a valid leave type'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Please select valid From and To dates'; end if;
  if public.fy_of(p_from) <> public.fy_of(p_to) then
    raise exception 'Leave cannot cross 31 March. Please apply separately for each financial year.';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please enter a reason'; end if;

  if coalesce(p_half, false) then
    if not lt.allow_half_day then raise exception '% does not allow half-day leave', lt.name; end if;
    if p_from <> p_to then raise exception 'Half day can be applied for a single date only'; end if;
    if p_session not in ('first', 'second') then raise exception 'Choose first half or second half'; end if;
  end if;

  d := public.count_leave_days(p_from, p_to);
  if d = 0 then raise exception 'The selected dates are all weekly offs / holidays – no leave needed'; end if;
  if coalesce(p_half, false) then d := 0.5; end if;

  if exists (
    select 1 from leave_requests r
    where r.employee_id = me.id and r.status in ('pending_manager', 'pending_hr', 'approved')
      and r.from_date <= p_to and r.to_date >= p_from
      and not (coalesce(p_half, false) and r.half_day and r.half_session <> p_session)
  ) then
    raise exception 'You already have a leave request on these dates';
  end if;

  if not lt.unlimited then
    select b.balance - b.pending into avail
    from public.leave_balances(public.fy_of(p_from), me.id) b where b.leave_type_id = lt.id;
    if coalesce(avail, 0) < d then
      raise exception 'Insufficient % balance: % day(s) available, % requested. Apply the extra days as LOP.',
        lt.name, coalesce(avail, 0), d;
    end if;
  end if;

  st := case when exists (select 1 from profiles m where m.id = me.manager_id and m.is_active)
             then 'pending_manager' else 'pending_hr' end;

  insert into leave_requests (employee_id, leave_type_id, from_date, to_date, half_day, half_session, days, fy, reason, status)
  values (me.id, lt.id, p_from, p_to, coalesce(p_half, false),
          case when coalesce(p_half, false) then p_session end, d, public.fy_of(p_from), trim(p_reason), st)
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.decide_leave(p_id bigint, p_approve boolean, p_remarks text)
returns req_status
language plpgsql security definer set search_path = public as $$
declare
  r    leave_requests;
  hr   boolean := public.is_hr();
  rem  text := nullif(trim(coalesce(p_remarks, '')), '');
  ns   req_status;
begin
  select * into r from leave_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.employee_id = auth.uid() then raise exception 'You cannot approve your own request'; end if;

  if r.status = 'pending_manager' and public.is_manager_of(r.employee_id) then
    ns := case when not p_approve then 'rejected' when hr then 'approved' else 'pending_hr' end;
    update leave_requests set status = ns, manager_id = auth.uid(), manager_remarks = rem, manager_at = now(),
      hr_id = case when hr and p_approve then auth.uid() end, hr_at = case when hr and p_approve then now() end
    where id = p_id;
  elsif r.status in ('pending_manager', 'pending_hr') and hr then
    ns := case when p_approve then 'approved' else 'rejected' end;
    update leave_requests set status = ns, hr_id = auth.uid(), hr_remarks = rem, hr_at = now() where id = p_id;
  elsif r.status in ('pending_manager', 'pending_hr') then
    raise exception 'You are not allowed to act on this request';
  else
    raise exception 'This request has already been processed';
  end if;
  return ns;
end $$;

create or replace function public.cancel_leave(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r leave_requests;
begin
  select * into r from leave_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.employee_id = auth.uid() then
    if not (r.status in ('pending_manager', 'pending_hr') or (r.status = 'approved' and r.from_date > public.today_local())) then
      raise exception 'Only pending requests or future approved leave can be cancelled';
    end if;
  elsif public.is_hr() then
    if r.status in ('rejected', 'cancelled') then raise exception 'This request is already closed'; end if;
  else
    raise exception 'Not allowed';
  end if;
  update leave_requests set status = 'cancelled', cancelled_at = now() where id = p_id;
end $$;

-- =====================================================================
--  Comp-off workflow
-- =====================================================================
create or replace function public.request_comp_off(p_date date, p_days numeric, p_reason text) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; new_id bigint; st req_status;
begin
  select * into me from profiles where id = auth.uid() and is_active;
  if not found then raise exception 'Not allowed'; end if;
  if not exists (select 1 from leave_types where is_comp_off and active) then
    raise exception 'HR has not set up a Comp-Off leave type yet';
  end if;
  if p_date is null or p_date > public.today_local() then raise exception 'Choose the date you worked (today or earlier)'; end if;
  if public.is_working_day(p_date) then raise exception 'Comp-off can be requested only for a weekly off or holiday you worked on'; end if;
  if p_days not in (0.5, 1) then raise exception 'Days must be 0.5 or 1'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please enter a reason'; end if;
  if exists (select 1 from comp_off_requests where employee_id = me.id and work_date = p_date
             and status in ('pending_manager', 'pending_hr', 'approved')) then
    raise exception 'You already have a comp-off request for this date';
  end if;
  st := case when exists (select 1 from profiles m where m.id = me.manager_id and m.is_active)
             then 'pending_manager' else 'pending_hr' end;
  insert into comp_off_requests (employee_id, work_date, days, reason, status)
  values (me.id, p_date, p_days, trim(p_reason), st) returning id into new_id;
  return new_id;
end $$;

create or replace function public.decide_comp_off(p_id bigint, p_approve boolean, p_remarks text)
returns req_status
language plpgsql security definer set search_path = public as $$
declare
  r    comp_off_requests;
  hr   boolean := public.is_hr();
  rem  text := nullif(trim(coalesce(p_remarks, '')), '');
  ns   req_status;
  co   uuid;
begin
  select * into r from comp_off_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.employee_id = auth.uid() then raise exception 'You cannot approve your own request'; end if;

  if r.status = 'pending_manager' and public.is_manager_of(r.employee_id) then
    ns := case when not p_approve then 'rejected' when hr then 'approved' else 'pending_hr' end;
    update comp_off_requests set status = ns, manager_id = auth.uid(), manager_remarks = rem, manager_at = now(),
      hr_id = case when hr and p_approve then auth.uid() end, hr_at = case when hr and p_approve then now() end
    where id = p_id;
  elsif r.status in ('pending_manager', 'pending_hr') and hr then
    ns := case when p_approve then 'approved' else 'rejected' end;
    update comp_off_requests set status = ns, hr_id = auth.uid(), hr_remarks = rem, hr_at = now() where id = p_id;
  elsif r.status in ('pending_manager', 'pending_hr') then
    raise exception 'You are not allowed to act on this request';
  else
    raise exception 'This request has already been processed';
  end if;

  if ns = 'approved' then
    select id into co from leave_types where is_comp_off and active limit 1;
    if co is null then raise exception 'No active Comp-Off leave type'; end if;
    insert into leave_ledger (employee_id, leave_type_id, fy, kind, days, note, ref_id)
    values (r.employee_id, co, public.fy_of(r.work_date), 'comp_off', r.days,
            'Worked on ' || to_char(r.work_date, 'DD/MM/YYYY'), r.id);
  end if;
  return ns;
end $$;

create or replace function public.cancel_comp_off(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r comp_off_requests;
begin
  select * into r from comp_off_requests where id = p_id for update;
  if not found or r.employee_id <> auth.uid() then raise exception 'Not allowed'; end if;
  if r.status not in ('pending_manager', 'pending_hr') then raise exception 'Only pending requests can be cancelled'; end if;
  update comp_off_requests set status = 'cancelled' where id = p_id;
end $$;

-- =====================================================================
--  Leave calendar – who is on leave (reason hidden from colleagues)
-- =====================================================================
create or replace function public.leave_calendar(p_from date, p_to date)
returns table (
  id bigint, employee_id uuid, full_name text, department text,
  leave_type_id uuid, from_date date, to_date date, days numeric,
  half_day boolean, half_session text, status req_status
)
language sql stable security definer set search_path = public as $$
  select r.id, r.employee_id, p.full_name, p.department, r.leave_type_id, r.from_date, r.to_date, r.days,
         r.half_day, r.half_session, r.status
  from leave_requests r join profiles p on p.id = r.employee_id
  where public.is_active_user()
    and r.from_date <= p_to and r.to_date >= p_from
    and (r.status = 'approved'
         or (r.status in ('pending_manager', 'pending_hr') and public.can_view(r.employee_id)))
  order by r.from_date;
$$;

-- =====================================================================
--  Attendance
-- =====================================================================
create or replace function public.check_in() returns attendance
language plpgsql security definer set search_path = public as $$
declare a attendance;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_active) then raise exception 'Not allowed'; end if;
  select * into a from attendance where employee_id = auth.uid() and work_date = public.today_local();
  if found and a.check_in is not null then raise exception 'You have already checked in today'; end if;
  insert into attendance (employee_id, work_date, check_in) values (auth.uid(), public.today_local(), now())
  on conflict (employee_id, work_date) do update set check_in = excluded.check_in
  returning * into a;
  return a;
end $$;

create or replace function public.check_out() returns attendance
language plpgsql security definer set search_path = public as $$
declare a attendance;
begin
  update attendance set check_out = now()
  where employee_id = auth.uid() and work_date = public.today_local() and check_in is not null
  returning * into a;
  if not found then raise exception 'Please check in first'; end if;
  return a;
end $$;

-- =====================================================================
--  Self-service profile + password flag
-- =====================================================================
create or replace function public.update_my_profile(p_phone text, p_dob date, p_photo_url text) returns void
language sql security definer set search_path = public as $$
  update profiles set phone = nullif(trim(p_phone), ''), date_of_birth = p_dob, photo_url = p_photo_url
  where id = auth.uid();
$$;

create or replace function public.password_changed() returns void
language sql security definer set search_path = public as $$
  update profiles set must_change_password = false where id = auth.uid();
$$;

-- =====================================================================
--  Year-end: carry forward unused balance into the next FY (re-runnable)
-- =====================================================================
create or replace function public.close_fy(p_fy int) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; rec record;
begin
  if not public.is_hr() then raise exception 'Only HR can close a financial year'; end if;
  delete from leave_ledger where fy = p_fy + 1 and kind = 'carry_forward';
  for rec in
    select b.employee_id, b.leave_type_id,
           least(b.balance, coalesce(t.carry_forward_max, b.balance)) as cf
    from public.leave_balances(p_fy) b
    join leave_types t on t.id = b.leave_type_id
    join profiles p on p.id = b.employee_id
    where t.carry_forward and not t.unlimited and p.is_active
  loop
    if rec.cf > 0 then
      insert into leave_ledger (employee_id, leave_type_id, fy, kind, days, note)
      values (rec.employee_id, rec.leave_type_id, p_fy + 1, 'carry_forward', rec.cf,
              'Carried forward from FY ' || p_fy || '-' || right((p_fy + 1)::text, 2));
      n := n + 1;
    end if;
  end loop;
  insert into fy_closures (fy, closed_by) values (p_fy, auth.uid())
  on conflict (fy) do update set closed_by = excluded.closed_by, closed_at = now();
  return n;
end $$;

-- =====================================================================
--  Row Level Security
-- =====================================================================
alter table public.settings          enable row level security;
alter table public.profiles          enable row level security;
alter table public.leave_types       enable row level security;
alter table public.holidays          enable row level security;
alter table public.leave_ledger      enable row level security;
alter table public.leave_requests    enable row level security;
alter table public.comp_off_requests enable row level security;
alter table public.attendance        enable row level security;
alter table public.fy_closures       enable row level security;

-- reference data: everyone signed in can read, HR can change
create policy "read settings"    on public.settings    for select to authenticated using (public.is_active_user());
create policy "hr settings"      on public.settings    for update to authenticated using (public.is_hr()) with check (public.is_hr());
create policy "read types"       on public.leave_types for select to authenticated using (public.is_active_user());
create policy "hr types"         on public.leave_types for all    to authenticated using (public.is_hr()) with check (public.is_hr());
create policy "read holidays"    on public.holidays    for select to authenticated using (public.is_active_user());
create policy "hr holidays"      on public.holidays    for all    to authenticated using (public.is_hr()) with check (public.is_hr());
create policy "read closures"    on public.fy_closures for select to authenticated using (public.is_active_user());

-- employee directory: everyone signed in can read; only HR edits (accounts are created by the server API)
create policy "read profiles"    on public.profiles for select to authenticated using (public.is_active_user());
create policy "hr profiles"      on public.profiles for update to authenticated using (public.is_hr()) with check (public.is_hr());

-- personal data: self, reporting manager, HR
create policy "view ledger"      on public.leave_ledger      for select to authenticated using (public.can_view(employee_id));
create policy "hr ledger"        on public.leave_ledger      for all    to authenticated using (public.is_hr()) with check (public.is_hr());
create policy "view leave"       on public.leave_requests    for select to authenticated using (public.can_view(employee_id));
create policy "view comp-off"    on public.comp_off_requests for select to authenticated using (public.can_view(employee_id));
create policy "view attendance"  on public.attendance        for select to authenticated using (public.can_view(employee_id));
create policy "hr attendance"    on public.attendance        for all    to authenticated using (public.is_hr()) with check (public.is_hr());
-- (leave / comp-off requests are only written through the functions above)

-- =====================================================================
--  Storage bucket for profile photos (public read, users write own folder)
-- =====================================================================
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict (id) do nothing;
create policy "avatar insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatar update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatar delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
