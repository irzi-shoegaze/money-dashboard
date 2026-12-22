import "server-only";
import { createAdminClient } from "@/utils/supabase/admin";

// Receipt photos in Supabase Storage: a private bucket with no policies, so only the server's secret key reads or writes it.
// Every path starts with the owner's id.
const BUCKET = "receipts";
const bucket = () => createAdminClient().storage.from(BUCKET);
export const ownPath = (userId: string, path: string | null | undefined): path is string => !!path && path.startsWith(`${userId}/`);

/** The picture's real type from its first bytes, never from what the browser says. */
export function imageType(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  const is = (at: number, ...xs: number[]) => xs.every((x, i) => b[at + i] === x);
  if (is(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (is(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

export async function savePhoto(userId: string, bytes: Uint8Array, type: string) {
  const path = `${userId}/${crypto.randomUUID()}.${type.split("/")[1]}`;
  const { error } = await bucket().upload(path, bytes, { contentType: type });
  if (error) throw new Error(error.message);
  return path;
}
export const readPhoto = (path: string) => bucket().download(path);
export async function dropPhotos(paths: string[]) {
  if (!paths.length) return true;
  const { error } = await bucket().remove(paths);
  if (error) console.error("[broke] receipt photo:", error.message);
  return !error;
}

/** Deletes photos that no transaction or place in the reading queue points at any more. */
export async function sweepPhotos(userId: string): Promise<boolean> {
  const { data: files, error } = await bucket().list(userId, { limit: 1000 });
  if (error || !files?.length) return !error;
  const { data: rows, error: e2 } = await createAdminClient().from("transactions").select("receipt_path").eq("user_id", userId).not("receipt_path", "is", null).limit(1000);
  if (e2 || (rows?.length ?? 0) >= 1000) return false; // can't tell which are in use: keep them all
  const { data: queue, error: e3 } = await createAdminClient().from("receipt_queue").select("path").eq("user_id", userId);
  if (e3) return false;
  const used = new Set([...(rows ?? []).map((r) => r.receipt_path as string), ...queue.map((r) => r.path as string)]);
  // A photo saved in the last few minutes may still be waiting for its transaction.
  const gone = files.filter((f) => !rows?.length || !f.created_at || Date.now() - Date.parse(f.created_at) > 5 * 60_000).map((f) => `${userId}/${f.name}`).filter((p) => !used.has(p));
  if (!(await dropPhotos(gone))) return false;
  return files.length === 1000 && gone.length ? sweepPhotos(userId) : true;
}
