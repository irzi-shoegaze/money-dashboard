import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { pushKeys, sendPush } from "@/lib/push";
import { pushHostOk } from "@/lib/push-message";
import { sameOrigin } from "@/lib/setup";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

const Endpoint = z.string().max(1000).refine(pushHostOk);
const Device = z.object({ endpoint: Endpoint, keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }), hello: z.boolean().optional() });
const MAX_DEVICES = 10;
const no = (error: string, status: number) => NextResponse.json({ error }, { status });
const me = async () => (await (await createClient()).auth.getUser()).data.user;

/** The public key a browser needs to sign up for notifications. */
export async function GET() {
  if (!(await me())) return no("Belum masuk.", 401);
  return NextResponse.json({ key: (await pushKeys(createAdminClient())).public_key });
}

/** Remembers this device. hello: also send a first notification, so the person sees that it works. */
export async function POST(request: Request) {
  const user = await me();
  if (!user) return no("Belum masuk.", 401);
  if (!sameOrigin(request)) return no("Forbidden", 403);
  const b = Device.safeParse(await request.json().catch(() => null));
  if (!b.success) return no("Perangkat ini tidak didukung.", 400);
  const db = createAdminClient();
  const d = { endpoint: b.data.endpoint, user_id: user.id, p256dh: b.data.keys.p256dh, auth: b.data.keys.auth, tz: (await cookies()).get("tz")?.value.slice(0, 60) ?? null };
  const { error } = await db.from("push_devices").upsert(d, { onConflict: "endpoint" });
  if (error) return no("Gagal menyimpan. Coba lagi.", 500);
  const { data: old } = await db.from("push_devices").select("endpoint").eq("user_id", user.id).order("created_at", { ascending: false }).range(MAX_DEVICES, 100);
  if (old?.length) await db.from("push_devices").delete().in("endpoint", old.map((o) => o.endpoint));
  if (b.data.hello && !(await sendPush(db, await pushKeys(db), d, { title: "Notifikasi aktif", body: "broke akan mengabari soal tagihan dan budget.", url: "/" }, new URL(request.headers.get("origin")!).origin)))
    return no("Tersimpan, tapi notifikasi percobaan gagal dikirim.", 502);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const user = await me();
  if (!user) return no("Belum masuk.", 401);
  if (!sameOrigin(request)) return no("Forbidden", 403);
  const b = z.object({ endpoint: z.string().max(1000) }).safeParse(await request.json().catch(() => null));
  if (!b.success) return no("Bad request", 400);
  const { error } = await createAdminClient().from("push_devices").delete().eq("endpoint", b.data.endpoint).eq("user_id", user.id);
  return error ? no("Gagal mematikan. Coba lagi.", 500) : NextResponse.json({ ok: true });
}
