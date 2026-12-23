import { NextResponse } from "next/server";
import { allRows } from "@/lib/data";
import { toCsv, type ExportRow } from "@/lib/export";
import { displayName, fmtFor, todayIn } from "@/lib/format";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

type Row = Omit<ExportRow, "name"> & { name: string; merchant_name: string | null; custom_name: string | null };

/** Every transaction of the signed-in person as a CSV file. Receipt photos and receipt lines are left out. */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Belum masuk." }, { status: 401 });
  const rows = await allRows<Row>((from, to) =>
    supabase.from("transactions").select("date, amount, my_amount, currency, name, merchant_name, custom_name, note, tags, ignored, category:categories(label), account:accounts(name, custom_name)")
      .eq("user_id", user.id).order("date", { ascending: false }).order("id").range(from, to));
  const csv = toCsv(rows.map((r) => ({ ...r, amount: Number(r.amount), name: displayName(r) })), fmtFor(user.user_metadata?.profile).currency);
  const day = todayIn((await cookies()).get("tz")?.value);
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="broke-${day}.csv"`, "cache-control": "private, no-store" } });
}
