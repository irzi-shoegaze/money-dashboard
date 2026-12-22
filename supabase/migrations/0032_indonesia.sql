-- Indonesia first: rupiah as the default home currency and the everyday categories relabelled in Bahasa Indonesia.
-- Keys stay as they are, because bank feeds, the plan and the AI tools look categories up by key.

create or replace function public.home_currency() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select upper(u.raw_user_meta_data #>> '{profile,currency}') from auth.users u
    where u.id = (select auth.uid()) and u.raw_user_meta_data #>> '{profile,currency}' ~* '^[a-z]{3}$'), 'IDR')
$$;

-- hidden: a built-in category the pickers don't offer. Rows already filed under it keep it and still count.
alter table public.categories add column if not exists hidden boolean not null default false;

update public.categories c set label = v.label, icon = v.icon, color = v.color, hidden = v.hidden
from (values
  ('RENT_AND_UTILITIES', 'Kosan', 'home', '#5856D6', false),
  ('FOOD_AND_DRINK', 'Makan & Minum', 'dining', '#FF9500', false),
  ('TRANSPORTATION', 'Transportasi & Bensin', 'transport', '#007AFF', false),
  ('GENERAL_MERCHANDISE', 'Belanja', 'shopping', '#FF2D55', false),
  ('MEDICAL', 'Kesehatan', 'health', '#FF3B30', false),
  ('ENTERTAINMENT', 'Hiburan', 'entertainment', '#AF52DE', false),
  ('OTHER', 'Lainnya', 'other', '#8E8E93', false),
  ('INCOME', 'Pemasukan', 'income', '#34C759', false),
  ('TRANSFER_IN', 'Transfer masuk', 'transfer', '#8E8E93', false),
  ('TRANSFER_OUT', 'Transfer keluar', 'transfer', '#8E8E93', false),
  ('GROCERIES', 'Belanja dapur', 'groceries', '#34C759', true),
  ('HOME_IMPROVEMENT', 'Rumah', 'home', '#A2845E', true),
  ('PERSONAL_CARE', 'Perawatan diri', 'personal_care', '#00C7BE', true),
  ('GENERAL_SERVICES', 'Jasa', 'services', '#8E8E93', true),
  ('GOVERNMENT_AND_NON_PROFIT', 'Pajak & donasi', 'taxes', '#8E8E93', true),
  ('TRAVEL', 'Perjalanan', 'travel', '#32ADE6', true),
  ('BANK_FEES', 'Biaya bank', 'fees', '#8E8E93', true),
  ('CREDIT_CARD_PAYMENT', 'Pembayaran kartu kredit', 'credit_card', '#8E8E93', true),
  ('LOAN_PAYMENTS', 'Pembayaran pinjaman', 'loan', '#5856D6', true)
) as v(key, label, icon, color, hidden)
where c.user_id is null and c.key = v.key;

-- Savings are a transfer, like money moved between your own accounts: they never count as spending.
insert into public.categories (user_id, key, label, icon, color, kind)
select null, v.key, v.label, v.icon, v.color, v.kind
from (values
  ('SUBSCRIPTIONS', 'Langganan', 'subscriptions', '#32ADE6', 'spend'),
  ('FAMILY_SUPPORT', 'Kirim Orang Tua', 'family', '#00C7BE', 'spend'),
  ('SAVINGS', 'Tabungan', 'savings', '#34C759', 'transfer')
) as v(key, label, icon, color, kind)
where not exists (select 1 from public.categories c where c.user_id is null and c.key = v.key);
