import { NextResponse } from "next/server";
import { dropPhotos, ownPath, readPhoto } from "@/lib/receipt-store";
import { sameOrigin } from "@/lib/setup";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

type Ctx = { params: Promise<{ id: string }> };
const table = () => createAdminClient().from("receipt_queue");
const gone = () => NextResponse.json({ error: "Fotonya sudah tidak ada di antrean." }, { status: 404 });

async function own(ctx: Ctx) {
  const { id } = await ctx.params;
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await table().select("path").eq("id", id).eq("user_id", user.id).maybeSingle();
  return ownPath(user.id, data?.path) ? { id, userId: user.id, path: data!.path as string } : null;
}

export async function GET(_: Request, ctx: Ctx) {
  const r = await own(ctx);
  const { data } = r ? await readPhoto(r.path) : { data: null };
  if (!data) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(data, { headers: { "content-type": data.type || "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
}

/** Back in line, after a photo couldn't be read. */
export async function POST(request: Request, ctx: Ctx) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const r = await own(ctx);
  if (!r) return gone();
  const { error } = await table().update({ status: "waiting", error: null, attempts: 0 }).eq("id", r.id).eq("user_id", r.userId).eq("status", "failed");
  return error ? NextResponse.json({ error: "Gagal. Coba lagi." }, { status: 500 }) : NextResponse.json({ ok: true });
}

export async function DELETE(request: Request, ctx: Ctx) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const r = await own(ctx);
  if (!r) return gone();
  // The row first: if it was just saved as a transaction, the photo belongs to that now.
  const { data, error } = await table().delete().eq("id", r.id).eq("user_id", r.userId).select("path").maybeSingle();
  if (error) return NextResponse.json({ error: "Gagal menghapus foto." }, { status: 500 });
  if (data) await dropPhotos([data.path]);
  return NextResponse.json({ ok: true });
}
