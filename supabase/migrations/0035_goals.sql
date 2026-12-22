-- Savings goals, what went into them, and how you like to split your pay. All of it is your own editable data.
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  target numeric not null check (target > 0),
  starting numeric not null default 0 check (starting >= 0), -- saved before you began here: counts as progress, not as pace
  target_date date,
  icon text not null default 'savings',
  color text not null default '#0ea5a4' check (color ~ '^#[0-9a-fA-F]{6}$'),
  note text check (char_length(note) <= 500),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.goal_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  goal_id uuid not null references public.savings_goals on delete cascade,
  transaction_id uuid unique references public.transactions on delete cascade, -- null: typed in by hand
  amount numeric not null check (amount > 0),
  date date not null,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
-- Percent of pay per purpose. One row per person.
create table if not exists public.pay_allocations (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  needs int not null default 40, family int not null default 13, subscriptions int not null default 5, savings int not null default 25, fun int not null default 17,
  goal_id uuid references public.savings_goals on delete set null,
  hidden_txn uuid references public.transactions on delete set null, -- the pay whose card you closed
  check (least(needs, family, subscriptions, savings, fun) >= 0 and needs + family + subscriptions + savings + fun = 100)
);
create index if not exists savings_goals_user on public.savings_goals (user_id);
create index if not exists goal_deposits_user on public.goal_deposits (user_id);
create index if not exists goal_deposits_goal on public.goal_deposits (goal_id);
create index if not exists pay_allocations_goal on public.pay_allocations (goal_id);
create index if not exists pay_allocations_txn on public.pay_allocations (hidden_txn);

alter table public.savings_goals enable row level security;
alter table public.goal_deposits enable row level security;
alter table public.pay_allocations enable row level security;
create policy "own" on public.savings_goals for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- A deposit may only point at your own goal and your own transaction.
create policy "own" on public.goal_deposits for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.savings_goals g where g.id = goal_id and g.user_id = (select auth.uid()))
    and (transaction_id is null or exists (select 1 from public.transactions t where t.id = transaction_id and t.user_id = (select auth.uid()))));
create policy "own" on public.pay_allocations for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and (goal_id is null or exists (select 1 from public.savings_goals g where g.id = goal_id and g.user_id = (select auth.uid()))));
revoke all on public.savings_goals, public.goal_deposits, public.pay_allocations from anon;
grant select, insert, update, delete on public.savings_goals, public.goal_deposits, public.pay_allocations to authenticated;
grant all on public.savings_goals, public.goal_deposits, public.pay_allocations to service_role;

-- What a new person starts with: rows, not code. Change or empty this table to change it.
create table if not exists public.goal_examples (name text primary key, target numeric not null, target_date date, icon text not null, color text not null, note text);
alter table public.goal_examples enable row level security;
create policy "read" on public.goal_examples for select to authenticated using (true);
revoke all on public.goal_examples from anon, authenticated;
grant select on public.goal_examples to authenticated;
grant all on public.goal_examples to service_role;
insert into public.goal_examples values ('Dana Ausbildung Jerman', 50000000, '2028-09-01', 'travel', '#6d5ae6', 'Contoh. Ganti jumlah dan tanggalnya sesuai rencanamu.') on conflict do nothing;

-- Once per person: the first visit creates their split and copies the examples. Deleting the example never brings it back.
create or replace function public.start_goals() returns void
language plpgsql set search_path = '' as $$
declare first_goal uuid;
begin
  insert into public.pay_allocations (user_id) values ((select auth.uid())) on conflict do nothing;
  if not found then return; end if;
  insert into public.savings_goals (name, target, target_date, icon, color, note) select name, target, target_date, icon, color, note from public.goal_examples;
  select id into first_goal from public.savings_goals where user_id = (select auth.uid()) order by created_at limit 1;
  update public.pay_allocations set goal_id = first_goal where user_id = (select auth.uid());
end $$;
revoke execute on function public.start_goals() from public, anon;
grant execute on function public.start_goals() to authenticated;
