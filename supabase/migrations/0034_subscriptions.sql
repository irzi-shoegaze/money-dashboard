-- Subscription radar: what you said about a repeating charge, what it really costs you when it is shared, and which
-- transactions belong to it. Only the server writes these (src/app/api/recurring): no grants for the browser.
alter table public.recurring add column if not exists user_state text check (user_state in ('confirmed', 'not_subscription', 'stopped'));
alter table public.recurring add column if not exists stopped_at date;
alter table public.recurring add column if not exists custom_name text;
alter table public.recurring add column if not exists full_price numeric check (full_price > 0);
alter table public.recurring add column if not exists shared_by int check (shared_by between 1 and 50);
alter table public.recurring add column if not exists my_share numeric check (my_share >= 0);

alter table public.transactions add column if not exists recurring_id uuid references public.recurring on delete set null;
-- What this charge costs you when others pay part of it. Null: all of it.
alter table public.transactions add column if not exists my_amount numeric;
create index if not exists transactions_recurring on public.transactions (recurring_id);

-- money_rows (0015), counting only your share. Same rules otherwise; change both together with src/lib/data.ts.
create or replace function public.money_rows(start_date date, end_date date default null)
returns table (date date, category_id uuid, spend numeric, income numeric)
language sql stable set search_path = '' as $$
  with b as (
    select (select id from public.categories where user_id is null and key = 'OTHER') as other,
           (select id from public.categories where user_id is null and key = 'INCOME') as income,
           public.home_currency() as home
  ), r as (
    select t.date, coalesce(t.my_amount, t.amount) * public.fx(coalesce(t.currency, a.currency, b.home), b.home, t.date) as amount,
      coalesce(t.category_id, case when t.amount > 0 then b.other else b.income end) as category_id,
      not t.ignored and a.included as counted,
      coalesce(c.kind, case when t.amount > 0 then 'spend' else 'income' end) as kind
    from public.transactions t
    join public.accounts a on a.id = t.account_id
    left join public.categories c on c.id = t.category_id
    cross join b
    where t.user_id = (select auth.uid()) and t.date >= start_date and (end_date is null or t.date <= end_date)
  )
  select date, category_id,
    case when counted and kind = 'spend' and amount > 0 then amount else 0 end,
    case when counted and kind = 'income' and amount is not null then -amount else 0 end
  from r
$$;

-- txn_totals (0028), counting only your share, and in the home currency again as in 0015 (0028 had dropped that).
create or replace function public.txn_totals(q text default null, cat uuid default null, acct uuid default null, tag text default null, start_date date default null, end_date date default null)
returns table (money_out numeric, money_in numeric)
language sql stable set search_path = '' as $$
  with h as (select public.home_currency() as home), r as (
    select coalesce(t.my_amount, t.amount) * public.fx(coalesce(t.currency, a.currency, h.home), h.home, t.date) as amount
    from public.transactions t
    join public.accounts a on a.id = t.account_id
    left join public.categories c on c.id = t.category_id
    cross join h
    where t.user_id = (select auth.uid()) and not t.ignored and c.kind is distinct from 'transfer'
      and (q is null or t.name ilike '%' || q || '%' or t.merchant_name ilike '%' || q || '%' or t.custom_name ilike '%' || q || '%')
      and (cat is null or t.category_id = cat)
      and (acct is null or t.account_id = acct)
      and (tag is null or t.tags @> array[tag])
      and (start_date is null or t.date >= start_date)
      and (end_date is null or t.date <= end_date)
  )
  select coalesce(sum(amount) filter (where amount > 0), 0), coalesce(-sum(amount) filter (where amount < 0), 0) from r
$$;

-- A stream's cost per charge in the home currency: your share when it is shared (same rule as shareOf in src/lib/radar.ts).
create or replace function public.home_average(public.recurring) returns numeric
language sql stable set search_path = '' as $$
  select (case when $1.my_share is not null then $1.my_share
               when $1.shared_by > 1 then coalesce($1.full_price, $1.last_amount, $1.average_amount) / $1.shared_by
               else $1.average_amount end)
    * public.fx(coalesce((select a.currency from public.accounts a where a.id = $1.account_id), public.home_currency()), public.home_currency(), current_date)
$$;
