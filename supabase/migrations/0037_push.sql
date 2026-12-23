-- Phone notifications: this copy's own signing keys, the devices that said yes, and what was already told.
-- Like receipt_queue: no policies and no grants, so only the server's secret key can read these.
create table if not exists public.push_config (
  id boolean primary key default true check (id), -- one row
  public_key text not null,
  private_key text not null,
  last_run date -- the daily run happens once per date, however often its address is called
);
create table if not exists public.push_devices (
  endpoint text primary key check (char_length(endpoint) <= 1000),
  user_id uuid not null references auth.users on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  tz text,
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user on public.push_devices (user_id);
create table if not exists public.push_sent (
  user_id uuid not null references auth.users on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.push_config enable row level security;
alter table public.push_devices enable row level security;
alter table public.push_sent enable row level security;
revoke all on public.push_config, public.push_devices, public.push_sent from anon, authenticated;
grant all on public.push_config, public.push_devices, public.push_sent to service_role;

-- One person's bills due today or tomorrow, and this month's spending against each budget, for the daily run (nobody is
-- signed in there). It acts as that person for this one call, so money_rows and home_average keep the only copy of the rules.
create or replace function public.push_facts(u uuid, day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare bills jsonb; budgets jsonb;
begin
  perform set_config('request.jwt.claim.sub', u::text, true), set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', coalesce(r.custom_name, r.merchant_name), 'amount', public.home_average(r), 'date', r.next_date) order by r.next_date), '[]')
    into bills from public.recurring r
    where r.user_id = u and r.active and not r.is_income and r.status is distinct from 'TOMBSTONED'
      and coalesce(r.user_state, '') not in ('stopped', 'not_subscription') and r.next_date between day and day + 1;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label, 'budget', b.amount, 'spent', coalesce(m.spent, 0)) order by c.label), '[]')
    into budgets from public.budgets b
    join public.categories c on c.id = b.category_id
    left join (select category_id, sum(spend) as spent from public.money_rows(date_trunc('month', day)::date, day) group by 1) m on m.category_id = b.category_id
    where b.user_id = u;
  return jsonb_build_object('bills', bills, 'budgets', budgets);
end $$;
revoke execute on function public.push_facts(uuid, date) from public, anon, authenticated;
grant execute on function public.push_facts(uuid, date) to service_role;
