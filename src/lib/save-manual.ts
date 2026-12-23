import { createClient } from "@/utils/supabase/client";

export const NEW_CASH = "__cash";
export type ManualTxn = { account: string; date: string; amount: number; out: boolean; name: string; category: string | null; note?: string | null; tags?: string[] };

/** Saves a typed-in transaction, making the cash account first when it's needed. Its id, or what went wrong. */
export async function saveManual(t: ManualTxn): Promise<{ id: string; account: string } | { error: string }> {
  const supabase = createClient();
  let account = t.account;
  if (account === NEW_CASH) {
    const { data, error } = await supabase.from("accounts").insert({ name: "Tunai", type: "depository", subtype: "cash", current_balance: 0, manual: true }).select("id").single();
    if (error) return { error: /manual/.test(error.message) ? "Database perlu diperbarui dulu. Buka Setup." : "Gagal membuat akun tunai." };
    account = data.id as string;
  }
  // Bank convention: positive = money out.
  const { data, error } = await supabase.from("transactions").insert({
    account_id: account, date: t.date, amount: t.out ? t.amount : -t.amount, name: t.name, merchant_name: t.name,
    category_id: t.category, note: t.note ?? null, tags: t.tags ?? [], manual: true,
  }).select("id").single();
  return error ? { error: "Gagal menyimpan transaksi." } : { id: data.id as string, account };
}

/** It may be the next charge of something that repeats. */
export const findRecurring = () => fetch("/api/recurring/find", { method: "POST" }).catch(() => null);
