import { NextResponse } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/setup";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

const Body = z.object({ id: z.uuid(), balance: z.number().gt(-1e12).lt(1e12) });

/** Sets what a manual account holds now. Its stored balance is the one before any transaction, so that is what moves. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Belum masuk." }, { status: 401 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const b = Body.safeParse(await request.json().catch(() => null));
  if (!b.success) return NextResponse.json({ error: "Isi saldonya dengan angka." }, { status: 400 });
  const { data: a } = await supabase.from("accounts").select("current_balance, balance").eq("id", b.data.id).eq("user_id", user.id).eq("manual", true).maybeSingle<{ current_balance: number | null; balance: number | null }>();
  if (!a) return NextResponse.json({ error: "Akun itu tidak ditemukan." }, { status: 404 });
  const start = Math.round((Number(a.current_balance ?? 0) + b.data.balance - Number(a.balance ?? 0)) * 100) / 100;
  const { error } = await createAdminClient().from("accounts").update({ current_balance: start }).eq("id", b.data.id).eq("user_id", user.id).eq("manual", true);
  return error ? NextResponse.json({ error: "Gagal menyimpan saldo." }, { status: 500 }) : NextResponse.json({ ok: true });
}
