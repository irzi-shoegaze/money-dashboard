import { NextResponse } from "next/server";
import { z } from "zod";
import { belongs, cleanName, nextAfter } from "@/lib/recurring-find";
import { saveFoundRecurring, streamId } from "@/lib/recurring-save";
import { sameOrigin } from "@/lib/setup";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

const Body = z.object({ txn: z.uuid(), frequency: z.enum(["MONTHLY", "QUARTERLY", "ANNUALLY"]) });
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** "This transaction is a subscription": follows it from now on, even when it has been charged only once. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Belum masuk.", 401);
  if (!sameOrigin(request)) return no("Forbidden", 403);
  const b = Body.safeParse(await request.json().catch(() => null));
  if (!b.success) return no("Permintaan tidak lengkap.");
  const { data: t } = await supabase.from("transactions").select("id, name, merchant_name, amount, date, account_id").eq("id", b.data.txn).eq("user_id", user.id).maybeSingle();
  const name = t && cleanName(t.merchant_name || t.name);
  if (!t || !(Number(t.amount) > 0)) return no("Transaksi itu tidak ditemukan.", 404);
  if (!name) return no("Nama transaksi ini tidak bisa dikenali. Ubah namanya dulu.");
  const amount = Number(t.amount), today = new Date().toISOString().slice(0, 10);

  const db = createAdminClient();
  // One you had marked, or one broke had found and you turned off: pick that up again instead of adding a second.
  const { data: had } = await db.from("recurring").select("id, plaid_stream_id, last_amount, average_amount").eq("user_id", user.id);
  const prefix = streamId(user.id, "");
  const old = (had ?? []).filter((s) => s.plaid_stream_id.startsWith(prefix)).find((s) => {
    const key = s.plaid_stream_id.slice(prefix.length);
    return belongs({ name, date: t.date, amount, category: null }, { key, amount: Number(s.last_amount ?? s.average_amount) });
  });
  const { data: cat } = await db.from("categories").select("id").is("user_id", null).eq("key", "SUBSCRIPTIONS").maybeSingle();
  const fields = { user_state: "confirmed", active: true, stopped_at: null, status: "MATURE", frequency: b.data.frequency, last_amount: amount, average_amount: amount,
    last_date: t.date, next_date: nextAfter(t.date, b.data.frequency, today), category_id: cat?.id ?? null };
  const key = `out:${name}#${Math.round(amount)}`;
  const { error } = old
    ? await db.from("recurring").update(fields).eq("id", old.id)
    : await db.from("recurring").insert({ user_id: user.id, plaid_stream_id: streamId(user.id, key), merchant_name: (t.merchant_name || t.name).trim(), is_income: false, account_id: t.account_id, ...fields });
  if (error) {
    console.error("[broke] mark:", error.message);
    return no("Gagal menandai langganan.", 500);
  }
  if (cat) await supabase.from("transactions").update({ category_id: cat.id, checked_at: new Date().toISOString() }).eq("id", t.id);
  await saveFoundRecurring(user.id, today);
  return NextResponse.json({ ok: true });
}
