import { NextResponse } from "next/server";
import { dropPhotos, ownPath, readPhoto } from "@/lib/receipt-store";
import { sameOrigin } from "@/lib/setup";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

type Ctx = { params: Promise<{ id: string }> };

// The transaction must be the signed-in person's own, not one a partner shares with them.
async function own(ctx: Ctx) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("transactions").select("receipt_path").eq("id", id).eq("user_id", user.id).maybeSingle();
  const path = data?.receipt_path as string | null | undefined;
  return ownPath(user.id, path) ? { id, path, userId: user.id } : null;
}

/** The photo itself, served through the app so there is never a link to it that works for anyone else. */
export async function GET(_: Request, ctx: Ctx) {
  const r = await own(ctx);
  if (!r) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await readPhoto(r.path);
  if (error || !data) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(data, { headers: { "content-type": data.type || "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
}

/** Deletes the photo and what was read from it. The transaction stays. */
export async function DELETE(request: Request, ctx: Ctx) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const r = await own(ctx);
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await dropPhotos([r.path]))) return NextResponse.json({ error: "Gagal menghapus foto." }, { status: 500 });
  const { error } = await createAdminClient().from("transactions").update({ receipt_path: null, receipt_items: null }).eq("id", r.id).eq("user_id", r.userId);
  return error ? NextResponse.json({ error: "Gagal menghapus foto." }, { status: 500 }) : NextResponse.json({ ok: true });
}
