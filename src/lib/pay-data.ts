import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { displayName } from "@/lib/data";
import { lastPay } from "@/lib/goals";

/** The pay that came in during the last 10 days, or null. Income category only: a transfer from a friend isn't pay. */
export async function recentPay(supabase: SupabaseClient, userId: string, today: string, usual: number | null) {
  const { data } = await supabase.from("transactions").select("id, name, merchant_name, custom_name, amount, date, category:categories!inner(key)")
    .eq("user_id", userId).eq("ignored", false).eq("category.key", "INCOME").lt("amount", 0).gte("date", new Date(Date.parse(today) - 10 * 864e5).toISOString().slice(0, 10)).lte("date", today).limit(100);
  const t = lastPay((data ?? []).map((r) => ({ ...r, amount: Number(r.amount), date: r.date as string })), usual, today);
  return t && { id: t.id as string, name: displayName(t), amount: -t.amount, date: t.date };
}
