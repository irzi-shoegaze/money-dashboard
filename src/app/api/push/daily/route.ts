import { NextResponse } from "next/server";
import { notifyUser, pushKeys } from "@/lib/push";
import { createAdminClient } from "@/utils/supabase/admin";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const HOUR = 1; // UTC, the same as in vercel.json: 08:00 in Jakarta

// Vercel's cron calls this once a day. The address is public, so it only ever does that one job: at most once per date and
// never before its hour, and it answers nothing about anyone. With CRON_SECRET set, Vercel sends it and others are refused.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const now = new Date(), day = now.toISOString().slice(0, 10);
  if (now.getUTCHours() < HOUR) return NextResponse.json({ ok: true });
  const db = createAdminClient();
  const keys = await pushKeys(db);
  // One statement claims the date, so two calls at once can't both send.
  const { data: claimed } = await db.from("push_config").update({ last_run: day }).eq("id", true).or(`last_run.is.null,last_run.lt.${day}`).select("id");
  if (!claimed?.length) return NextResponse.json({ ok: true });

  const { data: devices } = await db.from("push_devices").select("endpoint, user_id, p256dh, auth, tz").order("created_at", { ascending: false }).limit(1000);
  const people = Object.values(Object.groupBy(devices ?? [], (d) => d.user_id as string)) as NonNullable<typeof devices>[];
  const origin = new URL(request.url).origin;
  for (let i = 0; i < people.length; i += 10)
    await Promise.all(people.slice(i, i + 10).map((ds) => notifyUser(db, keys, ds[0].user_id, ds, origin).catch((e) => console.error("[broke] daily push:", e instanceof Error ? e.message : e))));
  return NextResponse.json({ ok: true });
}
