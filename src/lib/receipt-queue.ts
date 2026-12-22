import "server-only";
import { parseReceipt, readError, type Receipt } from "@/lib/receipt";
import { createAdminClient } from "@/utils/supabase/admin";

// Photos the person asked their own computer to read ("Baca nanti dengan Claude"). Only the server touches this table, so
// every query names the owner. Handing a photo to the helper happens in lib/llm/gate.ts and nowhere else.
export type Queued = { id: string; status: "waiting" | "reading" | "ready" | "failed"; receipt: (Receipt & { category_id: string | null }) | null; error: string | null; created_at: string };
export const QUEUE_MAX = 30;
const STALE_MS = 6 * 60_000; // the helper gives up at 4.5 minutes, so after this it was switched off halfway
const TRIES = 3;
const table = () => createAdminClient().from("receipt_queue");

/** The built-in categories a photo may be filed under. Never names the person made up. */
export async function builtInCategories(userId: string) {
  const { data } = await createAdminClient().from("categories").select("id, key, label, hidden").or(`user_id.is.null,user_id.eq.${userId}`).order("label");
  return (data ?? []).filter((c) => !c.hidden && !c.key.startsWith("custom_")) as { id: string; key: string; label: string }[];
}

export async function listQueue(userId: string): Promise<Queued[]> {
  const { data, error } = await table().select("id, status, receipt, error, created_at").eq("user_id", userId).order("created_at");
  if (error) throw new Error(error.message);
  return data as Queued[];
}

/** The next photo, claimed so it is read once. One left halfway goes back in line, up to three times. */
export async function claimReceipt(userId: string) {
  const old = new Date(Date.now() - STALE_MS).toISOString();
  await table().update({ status: "failed", error: "Claude tidak selesai membaca foto ini. Coba lagi atau isi manual." }).eq("user_id", userId).eq("status", "reading").lt("claimed_at", old).gte("attempts", TRIES);
  await table().update({ status: "waiting" }).eq("user_id", userId).eq("status", "reading").lt("claimed_at", old);
  const { data: next } = await table().select("id, attempts").eq("user_id", userId).eq("status", "waiting").order("created_at").limit(1).maybeSingle();
  if (!next) return null;
  const { data } = await table().update({ status: "reading", claimed_at: new Date().toISOString(), attempts: next.attempts + 1 }).eq("id", next.id).eq("status", "waiting").select("id, path, day").maybeSingle();
  return data as { id: string; path: string; day: string } | null;
}

export const failReceipt = (userId: string, id: string, error: string) => table().update({ status: "failed", error }).eq("id", id).eq("user_id", userId).eq("status", "reading");

/** The helper's reply. It is data only: it waits here until the person checks it. False when the photo was deleted. */
export async function finishReceipt(userId: string, id: string, reply: string, ok: boolean) {
  const { data: row } = await table().select("day").eq("id", id).eq("user_id", userId).eq("status", "reading").maybeSingle();
  if (!row) return false;
  const cats = await builtInCategories(userId);
  const receipt = ok ? parseReceipt(reply, cats.map((c) => c.key), row.day) : null;
  if (!receipt) await failReceipt(userId, id, readError(reply) ?? (ok ? "Fotonya tidak terbaca. Isi manual, atau hapus lalu foto ulang." : "Claude gagal membaca foto ini. Coba lagi atau isi manual."));
  else await table().update({ status: "ready", error: null, receipt: { ...receipt, category_id: cats.find((c) => c.key === receipt.category)?.id ?? null } }).eq("id", id).eq("user_id", userId).eq("status", "reading");
  return true;
}
