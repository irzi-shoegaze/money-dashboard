import { NextResponse } from "next/server";
import { today as userToday } from "@/lib/data";
import { ymd } from "@/lib/format";
import { queueReader } from "@/lib/llm/gate";
import { helperProviders } from "@/lib/llm/helper";
import { listQueue, QUEUE_MAX } from "@/lib/receipt-queue";
import { dropPhotos, imageType, savePhoto } from "@/lib/receipt-store";
import { sameOrigin } from "@/lib/setup";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Photos waiting to be read or checked, and whether the computer that reads them is on. */
export async function GET() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return no("Belum masuk.", 401);
  const items = await listQueue(user.id);
  return NextResponse.json({ items, online: items.length > 0 && !!queueReader(await helperProviders(user.id), user)?.ready });
}

/** Puts one photo in line for the person's own computer. Only runs when they press the button that names the AI. */
export async function POST(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return no("Belum masuk.", 401);
  if (!sameOrigin(request)) return no("Forbidden", 403);
  if (!queueReader(await helperProviders(user.id), user)) return no("Komputermu belum terhubung. Buka Hubungkan AI, atau isi manual.", 409);
  const file = (await request.formData().catch(() => null))?.get("photo");
  if (!(file instanceof Blob) || file.size > 3 * 1024 * 1024) return no("Foto tidak ada atau lebih dari 3 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return no("Foto harus JPG, PNG, atau WebP.");
  if ((await listQueue(user.id)).length >= QUEUE_MAX) return no(`Antrean sudah penuh, ${QUEUE_MAX} foto. Cek dan simpan yang sudah terbaca dulu.`, 409);
  let path: string;
  try {
    path = await savePhoto(user.id, bytes, type);
  } catch (e) {
    console.error("[broke] receipt upload:", e instanceof Error ? e.message : e);
    return no("Gagal menyimpan foto. Coba lagi.", 500);
  }
  const { error } = await createAdminClient().from("receipt_queue").insert({ user_id: user.id, path, day: ymd(await userToday()) });
  if (error) {
    console.error("[broke] receipt queue:", error.message);
    await dropPhotos([path]);
    return no("Gagal menyimpan foto. Coba lagi.", 500);
  }
  return NextResponse.json({ ok: true });
}
