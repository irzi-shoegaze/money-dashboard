import "server-only";
import webpush from "web-push";
import { fmtFor, money0, todayIn } from "@/lib/format";
import { pushMessage, type PushFacts } from "@/lib/push-message";
import { createAdminClient } from "@/utils/supabase/admin";

type Device = { endpoint: string; user_id: string; p256dh: string; auth: string; tz: string | null };
type Keys = { public_key: string; private_key: string };
type Note = { title: string; body: string; url: string };
type Db = ReturnType<typeof createAdminClient>;

/** This copy's signing keys, made the first time they're needed. They stay in the database, so there is nothing to set up. */
export async function pushKeys(db: Db): Promise<Keys> {
  const read = () => db.from("push_config").select("public_key, private_key").maybeSingle<Keys>();
  const { data, error } = await read();
  if (error) throw new Error(error.message);
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  // Two requests at once: the first one's keys win, and both read those.
  await db.from("push_config").upsert({ id: true, public_key: k.publicKey, private_key: k.privateKey }, { onConflict: "id", ignoreDuplicates: true });
  const made = await read();
  if (!made.data) throw new Error(made.error?.message ?? "No push keys");
  return made.data;
}

/** Sends to one device. The text is encrypted for that device, so Apple or Google only pass it on. False when it didn't arrive. */
export async function sendPush(db: Db, keys: Keys, d: Pick<Device, "endpoint" | "p256dh" | "auth">, note: Note, origin: string) {
  try {
    await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(note), {
      // Apple wants a real https address or mailto here: the site's own.
      vapidDetails: { subject: origin.startsWith("https:") ? origin : "https://example.com", publicKey: keys.public_key, privateKey: keys.private_key },
      TTL: 12 * 3600, timeout: 8000,
    });
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await db.from("push_devices").delete().eq("endpoint", d.endpoint); // switched off on the phone
    else console.error("[broke] push:", status ?? (e instanceof Error ? e.message : e));
    return false;
  }
}

/** Tells one person what is new today, on all their devices. */
export async function notifyUser(db: Db, keys: Keys, uid: string, devices: Device[], origin: string) {
  const today = todayIn(devices[0].tz);
  const [{ data: facts, error }, { data: sent, error: sentError }, { data: u }] = await Promise.all([
    db.rpc("push_facts", { u: uid, day: today }),
    db.from("push_sent").select("key").eq("user_id", uid).order("sent_at", { ascending: false }).limit(1000),
    db.auth.admin.getUserById(uid),
  ]);
  if (error || sentError) throw new Error((error ?? sentError)!.message);
  const f = fmtFor(u.user?.user_metadata?.profile);
  const note = pushMessage(facts as PushFacts, new Set((sent ?? []).map((s) => s.key as string)), today, (n) => money0(n, null, f));
  if (!note) return false;
  const { keys: told, ...msg } = note;
  const arrived = await Promise.all(devices.map((d) => sendPush(db, keys, d, msg, origin)));
  if (!arrived.some(Boolean)) return false;
  await db.from("push_sent").upsert(told.map((key) => ({ user_id: uid, key })), { onConflict: "user_id,key", ignoreDuplicates: true });
  return true;
}
