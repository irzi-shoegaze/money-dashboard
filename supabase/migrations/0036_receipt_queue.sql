-- Photos waiting to be read by the AI app on the person's own computer ("Baca nanti dengan Claude").
-- The picture stays in the private receipts bucket. What was read waits here until the person saves or deletes it.
-- Like ai_jobs: no policies and no grants, so only the server's secret key can read these.
create table if not exists public.receipt_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  path text not null,
  day date not null, -- the person's own date when they sent it, for reading dates on the receipt
  status text not null default 'waiting' check (status in ('waiting', 'reading', 'ready', 'failed')),
  receipt jsonb,
  error text,
  attempts int not null default 0,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists receipt_queue_user on public.receipt_queue (user_id, created_at);
alter table public.receipt_queue enable row level security;
revoke all on public.receipt_queue from anon, authenticated;
grant all on public.receipt_queue to service_role;
