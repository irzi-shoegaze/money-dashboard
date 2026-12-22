-- Receipt photos. The picture sits in a private bucket and the transaction points at it.
-- The browser gets no write access to these columns and no storage policy: only the server touches them, after checking
-- the transaction is yours (src/app/api/receipts).
alter table public.transactions add column if not exists receipt_path text;
alter table public.transactions add column if not exists receipt_items jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;
