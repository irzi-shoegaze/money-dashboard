import { NextResponse } from "next/server";
import { categories, today as userToday } from "@/lib/data";
import { ymd } from "@/lib/format";
import { aiMode, queueReader, readReceipt, receiptProvider } from "@/lib/llm/gate";
import { providersFor } from "@/lib/llm/providers";
import { parseImages } from "@/lib/llm/shared";
import { parseReceipt, readError, receiptPrompt } from "@/lib/receipt";
import { sameOrigin } from "@/lib/setup";
import { createClient } from "@/utils/supabase/server";

export const maxDuration = 120;
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

const WHY: Record<string, string> = {
  off: "AI sedang dimatikan di Pengaturan, jadi foto hanya disimpan. Isi datanya manual.",
  local: "Kamu memilih AI hanya di komputer ini, tapi model lokalnya belum siap. Isi datanya manual.",
  summary: "Belum ada AI yang bisa membaca foto. Hubungkan Claude Code atau OpenRouter, atau isi manual.",
};

/** Which AI would read a photo, so the button can name it before anything is sent. */
export async function GET() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return no("Belum masuk.", 401);
  const all = await providersFor(user.id);
  const p = receiptProvider(all, user), q = queueReader(all, user);
  return NextResponse.json({ ...(p ? { provider: p.label, local: p.id === "local" } : { provider: null, reason: WHY[aiMode(user)] }), ...(q && { queue: { label: q.label, online: q.ready } }) });
}

/** Reads one photo the person chose to send. Nothing is saved here: the answer fills the confirm screen. */
export async function POST(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser(); // the live record: the AI mode must be current
  if (!user) return no("Belum masuk.", 401);
  if (!sameOrigin(request)) return no("Forbidden", 403);
  const { image } = (await request.json().catch(() => ({}))) as { image?: string };
  const [img] = parseImages([image]);
  if (!img) return no("Fotonya tidak terbaca. Pakai JPG atau PNG.");
  const provider = receiptProvider(await providersFor(user.id), user);
  if (!provider) return no(WHY[aiMode(user)], 409);
  // Built-in categories only: names you made up yourself stay here.
  const cats = (await categories()).filter((c) => !c.hidden && !c.key.startsWith("custom_"));
  const day = ymd(await userToday());
  try {
    const reply = await readReceipt(user, provider, receiptPrompt(cats, day), img, request.signal);
    const receipt = parseReceipt(reply, cats.map((c) => c.key), day);
    if (!receipt) return no(readError(reply) ?? "Fotonya tidak terbaca. Coba foto yang lebih terang dan lurus, atau isi manual.", 422);
    return NextResponse.json({ receipt: { ...receipt, category_id: cats.find((c) => c.key === receipt.category)?.id ?? null }, provider: provider.label });
  } catch (e) {
    console.error("[broke] receipt:", e instanceof Error ? e.message : e);
    return no("Gagal membaca foto. Coba lagi atau isi manual.", 502);
  }
}
