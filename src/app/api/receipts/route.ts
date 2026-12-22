import { NextResponse } from "next/server";
import { z } from "zod";
import { imageType, dropPhotos, savePhoto, sweepPhotos } from "@/lib/receipt-store";
import { saveFoundRecurring } from "@/lib/recurring-save";
import { sameOrigin } from "@/lib/setup";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

const Fields = z.object({
  name: z.string().trim().min(1).max(120),
  amount: z.number().positive().lt(1e11),
  out: z.boolean(),
  date: z.iso.date(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  account_id: z.union([z.uuid(), z.literal("cash")]),
  category_id: z.uuid().nullable(),
  note: z.string().trim().max(500).nullable(),
  items: z.array(z.object({ name: z.string().max(80), qty: z.number().nullable(), price: z.number().nullable() })).max(60),
});

/** Saves what the person confirmed: the photo to the private bucket, then the transaction that points at it. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Belum masuk.", 401);
  if (!sameOrigin(request)) return no("Forbidden", 403);
  const form = await request.formData().catch(() => null);
  let raw: unknown = null;
  try { raw = JSON.parse(String(form?.get("fields") ?? "")); } catch { /* answered below */ }
  const f = Fields.safeParse(raw);
  if (!f.success) return no("Nama, jumlah, dan tanggal harus diisi.");
  const file = form?.get("photo");
  if (!(file instanceof Blob) || file.size > 5 * 1024 * 1024) return no("Foto tidak ada atau lebih dari 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return no("Foto harus JPG, PNG, atau WebP.");

  // The account and category must be the person's own (or a built-in category). Read through their session, so RLS applies too.
  let account = f.data.account_id;
  if (account === "cash") {
    const { data: had } = await supabase.from("accounts").select("id").eq("user_id", user.id).eq("manual", true).eq("subtype", "cash").order("name").limit(1).maybeSingle();
    if (had) account = had.id;
    else {
      const { data, error } = await supabase.from("accounts").insert({ name: "Tunai", type: "depository", subtype: "cash", current_balance: 0, manual: true }).select("id").single();
      if (error) return no("Gagal membuat akun tunai.", 500);
      account = data.id;
    }
  }
  const [{ data: acct }, cat] = await Promise.all([
    supabase.from("accounts").select("id").eq("id", account).eq("user_id", user.id).maybeSingle(),
    f.data.category_id ? supabase.from("categories").select("id").eq("id", f.data.category_id).maybeSingle() : null,
  ]);
  if (!acct) return no("Akun itu tidak ditemukan.");
  if (cat && !cat.data) return no("Kategori itu tidak ditemukan.");

  let path: string;
  try {
    path = await savePhoto(user.id, bytes, type);
  } catch (e) {
    console.error("[broke] receipt upload:", e instanceof Error ? e.message : e);
    return no("Gagal menyimpan foto, jadi transaksinya belum dicatat. Coba lagi.", 500);
  }
  const { name, amount, out, date, currency, category_id, note, items } = f.data;
  const { data, error } = await createAdminClient().from("transactions").insert({
    user_id: user.id, account_id: account, date, amount: out ? amount : -amount, name, merchant_name: name, category_id, note: note || null, currency,
    manual: true, receipt_path: path, receipt_items: items.length ? items : null, ...(category_id ? { checked_at: new Date().toISOString() } : {}),
  }).select("id").single();
  if (error) {
    console.error("[broke] receipt transaction:", error.message);
    await dropPhotos([path]); // no transaction, no photo left behind
    return no("Gagal mencatat transaksi. Coba lagi.", 500);
  }
  await saveFoundRecurring(user.id).catch((e) => console.error("[broke] recurring:", e instanceof Error ? e.message : e));
  return NextResponse.json({ id: data.id });
}

/** Removes photos whose transaction is gone. Called after an account is deleted. */
export async function DELETE(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return no("Belum masuk.", 401);
  if (!sameOrigin(request)) return no("Forbidden", 403);
  return NextResponse.json({ ok: await sweepPhotos(user.id) });
}
