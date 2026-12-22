import { NextResponse } from "next/server";
import { z } from "zod";
import { saveFoundRecurring } from "@/lib/recurring-save";
import { sameOrigin } from "@/lib/setup";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

const Body = z.union([
  z.object({ state: z.enum(["confirmed", "not_subscription", "stopped"]) }),
  z.object({
    custom_name: z.string().trim().max(80).nullable(),
    full_price: z.number().positive().lt(1e11),
    shared_by: z.number().int().min(1).max(50),
    my_share: z.number().min(0).lt(1e11).nullable(),
  }).refine((b) => b.my_share == null || b.my_share <= b.full_price),
]);
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Your corrections to one subscription: not one, stopped, its name, and who it is shared with. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Belum masuk.", 401);
  if (!sameOrigin(request)) return no("Forbidden", 403);
  const b = Body.safeParse(await request.json().catch(() => null));
  if (!b.success) return no("Isi harga dan jumlah orang dengan benar.");
  const d = b.data;
  let patch: Record<string, unknown>;
  if ("state" in d) patch = { user_state: d.state, active: d.state === "confirmed", stopped_at: d.state === "stopped" ? new Date().toISOString().slice(0, 10) : null };
  else {
    // Not shared: no price to keep, the charges themselves say it.
    const shared = d.shared_by > 1 || (d.my_share != null && d.my_share < d.full_price);
    patch = { custom_name: d.custom_name || null, full_price: shared ? d.full_price : null, shared_by: shared ? d.shared_by : null, my_share: shared ? d.my_share : null };
  }
  const { data, error } = await createAdminClient().from("recurring").update(patch).eq("id", id).eq("user_id", user.id).select("id");
  if (error) return no("Gagal menyimpan.", 500);
  if (!data?.length) return no("Langganan itu tidak ditemukan.", 404);
  await saveFoundRecurring(user.id); // your part, on every charge it already has
  return NextResponse.json({ ok: true });
}
