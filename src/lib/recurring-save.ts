// Runs broke's own recurring finder over a user's transactions (every account: Plaid, feeds, imported statements,
// hand-added) and saves what it finds next to Plaid's streams. Plaid's own stream wins for the same merchant.
// Also moves a stream's next date forward once it has passed, so bills don't drop off "Coming up", and writes on each
// transaction which stream it belongs to and your part of it when the subscription is shared.
import { allRows } from "@/lib/data";
import { myAmount } from "@/lib/radar";
import { baseOf, belongs, cleanName, findRecurring, matchStreams, nextAfter, type Found, type FindRow } from "@/lib/recurring-find";
import { createAdminClient } from "@/utils/supabase/admin";

const OURS = "broke:";
const FREQ: Record<string, Found["frequency"]> = { WEEKLY: "WEEKLY", BIWEEKLY: "BIWEEKLY", SEMI_MONTHLY: "BIWEEKLY", MONTHLY: "MONTHLY", QUARTERLY: "QUARTERLY", ANNUALLY: "ANNUALLY" };

type Txn = { id: string; name: string; merchant_name: string | null; amount: number; date: string; account_id: string; recurring_id: string | null; my_amount: number | null; category: { key: string; id: string } | null };
type Stream = {
  id: string; plaid_stream_id: string; merchant_name: string; is_income: boolean; frequency: string; next_date: string | null; status: string | null;
  average_amount: number; last_amount: number | null; user_state: string | null; full_price: number | null; shared_by: number | null; my_share: number | null;
};
const COLS = "id, plaid_stream_id, merchant_name, is_income, frequency, next_date, status, average_amount, last_amount, user_state, full_price, shared_by, my_share";
export const streamId = (userId: string, key: string) => `${OURS}${userId}:${key}`;

export async function saveFoundRecurring(userId: string, today = new Date().toISOString().slice(0, 10)) {
  const db = createAdminClient();
  const since = new Date(Date.parse(today) - 400 * 864e5).toISOString().slice(0, 10);
  const [txns, { data: streams }, { data: cats }] = await Promise.all([
    allRows<Txn>((f, t) => db.from("transactions").select("id, name, merchant_name, amount, date, account_id, recurring_id, my_amount, category:categories(key, id)")
      .eq("user_id", userId).eq("ignored", false).gte("date", since).order("id").range(f, t)),
    db.from("recurring").select(COLS).eq("user_id", userId),
    db.from("categories").select("id, key").is("user_id", null),
  ]);
  const all = (streams ?? []) as Stream[];
  const prefix = streamId(userId, "");
  const bank = all.filter((s) => !s.plaid_stream_id.startsWith(OURS));
  const ours = new Map(all.filter((s) => s.plaid_stream_id.startsWith(prefix)).map((s) => [s.plaid_stream_id.slice(prefix.length), s]));
  const keyOf = (income: boolean, name: string) => `${income ? "in" : "out"}:${cleanName(name)}`;
  const covered = new Set(bank.map((s) => keyOf(s.is_income, s.merchant_name)));

  // Plaid's predicted date can be in the past until the next charge posts: roll it forward on its own rhythm.
  for (const s of bank) {
    const f = FREQ[s.frequency];
    if (s.next_date && s.next_date < today && f && s.status !== "TOMBSTONED")
      await db.from("recurring").update({ next_date: nextAfter(s.next_date, f, today) }).eq("id", s.id);
  }

  const rows: FindRow[] = txns.map((t) => ({ id: t.id, name: t.merchant_name || t.name, date: t.date, amount: Number(t.amount), category: t.category?.key ?? null }));
  const accountOf = new Map(txns.map((t) => [t.id, t.account_id]));
  const catId = new Map((cats ?? []).map((c) => [c.key as string, c.id as string]));
  const found = findRecurring(rows, today).filter((f) => !covered.has(baseOf(f.key)));
  const priceOf = (s: Stream) => Number(s.last_amount ?? s.average_amount);
  const match = matchStreams(found, [...ours].map(([key, s]) => ({ key, amount: priceOf(s) })));

  const seen = new Set<string>();
  const members: { stream: Stream; ids: string[] }[] = [];
  for (const f of found) {
    const old = ours.get(match.get(f.key) ?? "");
    const fields = { merchant_name: f.merchant, frequency: f.frequency, average_amount: f.average, last_amount: f.last_amount, last_date: f.last_date,
      next_date: f.next_date, is_income: f.is_income, status: old?.user_state === "confirmed" ? "MATURE" : f.status, account_id: accountOf.get(f.ids[f.ids.length - 1]) ?? null };
    // Existing: only the numbers change, so a category you picked or a stream you hid stays as you left it.
    if (old) {
      seen.add(match.get(f.key)!);
      await db.from("recurring").update(fields).eq("id", old.id);
      members.push({ stream: { ...old, ...fields }, ids: f.ids });
    } else {
      const { data } = await db.from("recurring").insert({ user_id: userId, plaid_stream_id: streamId(userId, f.key), ...fields, category_id: f.category ? catId.get(f.category) ?? null : null }).select(COLS).single();
      if (data) members.push({ stream: data as Stream, ids: f.ids });
    }
  }

  // Streams the finder doesn't see: ones you marked yourself, and Plaid's. Their charges are matched by name and price,
  // each charge going to the nearest one.
  const taken = new Set(members.flatMap((m) => m.ids));
  const rest = [
    ...[...ours].filter(([key, s]) => !seen.has(key) && s.user_state === "confirmed").map(([key, s]) => ({ key, s })),
    ...bank.map((s) => ({ key: keyOf(s.is_income, s.merchant_name), s })),
  ].map((x) => ({ ...x, amount: priceOf(x.s), rows: [] as FindRow[] }));
  for (const r of rows) {
    if (taken.has(r.id!)) continue;
    const best = rest.filter((x) => belongs(r, x)).sort((a, b) => Math.abs(a.amount - Math.abs(r.amount)) - Math.abs(b.amount - Math.abs(r.amount)))[0];
    best?.rows.push(r);
  }
  for (const { key, s, rows: rs } of rest) {
    members.push({ stream: s, ids: rs.map((r) => r.id!) });
    const last = rs.sort((a, b) => a.date.localeCompare(b.date)).at(-1), f = FREQ[s.frequency];
    if (!ours.has(key) || !last || !f) continue;
    await db.from("recurring").update({ last_amount: Math.abs(last.amount), average_amount: Math.abs(last.amount), last_date: last.date, next_date: nextAfter(last.date, f, today), status: "MATURE" }).eq("id", s.id);
  }

  // Found before, not now (the charges stopped, or were deleted): ended, not deleted, so your choices on it stay.
  const gone = [...ours].filter(([key, s]) => !seen.has(key) && s.user_state !== "confirmed" && s.status !== "TOMBSTONED").map(([, s]) => s.id);
  if (gone.length) await db.from("recurring").update({ status: "TOMBSTONED" }).in("id", gone);

  // Which stream each charge belongs to, and your part of it. Only rows that change are written.
  const want = new Map<string, { recurring_id: string; my_amount: number | null }>();
  const amountOf = new Map(rows.map((r) => [r.id!, r.amount]));
  for (const { stream: s, ids } of members) {
    if (s.user_state === "not_subscription") continue;
    for (const id of ids) want.set(id, { recurring_id: s.id, my_amount: s.is_income ? null : myAmount(amountOf.get(id)!, s) });
  }
  const writes = new Map<string, { to: { recurring_id: string | null; my_amount: number | null }; ids: string[] }>();
  for (const t of txns) {
    const to = want.get(t.id) ?? { recurring_id: null, my_amount: null };
    if (t.recurring_id === to.recurring_id && (t.my_amount == null ? null : Number(t.my_amount)) === to.my_amount) continue;
    const k = JSON.stringify(to);
    writes.set(k, { to, ids: [...(writes.get(k)?.ids ?? []), t.id] });
  }
  for (const { to, ids } of writes.values())
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await db.from("transactions").update(to).in("id", ids.slice(i, i + 100)).eq("user_id", userId);
      if (error) throw new Error(error.message);
    }
  return { found: found.length };
}
