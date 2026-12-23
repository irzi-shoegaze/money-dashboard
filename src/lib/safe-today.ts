// "Aman dibelanjakan hari ini": what's in everyday accounts, minus what is already spoken for, over the days until pay.
// Pure, no "@/" imports: `node src/lib/safe-today.test.ts` runs it.
import { addDays, isPaycheck, type Stream } from "./insights.ts";

type Acct = { type: string; subtype: string | null; current_balance: number | null; included: boolean };
type Goal = { need: number | null; deposits: { amount: number; date: string }[] };
const STEP: Record<string, number> = { WEEKLY: 7, BIWEEKLY: 14, SEMI_MONTHLY: 15 };
const PER_MONTH: Record<string, number> = { WEEKLY: 52 / 12, BIWEEKLY: 26 / 12, SEMI_MONTHLY: 2, MONTHLY: 1 };
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/** Null with no everyday account to spend from. need: per month to reach a goal on its date; what went in this month counts. */
export function safeToday(o: { accts: Acct[]; streams: Stream[]; goals: Goal[]; spentToday: number; today: string; unit?: number }) {
  const { today, unit = 1 } = o;
  const everyday = o.accts.filter((a) => a.included && a.type === "depository" && a.subtype !== "savings" && a.subtype !== "cd");
  if (!everyday.length) return null;
  const cash = sum(everyday.map((a) => Number(a.current_balance ?? 0)));
  const cards = sum(o.accts.filter((a) => a.included && a.type === "credit").map((a) => Math.max(0, Number(a.current_balance ?? 0))));
  // The main pay, not the soonest money in: a small weekly side income is not payday. No pay date known: the month's end.
  const pay = o.streams.filter((s) => isPaycheck(s) && s.frequency in PER_MONTH && s.next_date && s.next_date > today && s.next_date <= addDays(today, 45))
    .sort((a, b) => b.average_amount * PER_MONTH[b.frequency] - a.average_amount * PER_MONTH[a.frequency])[0];
  const until = pay?.next_date ?? new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 1)).toISOString().slice(0, 10);
  const days = Math.max(1, Math.round((Date.parse(until) - Date.parse(today)) / 864e5));
  let bills = 0;
  for (const s of o.streams) if (!s.is_income && s.next_date && s.next_date >= today)
    for (let d = s.next_date; d < until; d = addDays(d, STEP[s.frequency] ?? 999)) bills += Number(s.average_amount);
  const goals = sum(o.goals.map((g) => Math.max(0, (g.need ?? 0) - sum(g.deposits.filter((d) => d.date.slice(0, 7) === today.slice(0, 7)).map((d) => d.amount)))));
  const left = cash - cards - bills - goals;
  // Today's share is set from the morning's money, so spending today comes off today and not off every day left.
  const share = Math.max(0, left + o.spentToday) / days;
  const safe = Math.max(0, Math.floor(Math.min(share - o.spentToday, Math.max(0, left)) / unit) * unit);
  return { safe, left, cash, cards, bills, goals, days, until, payKnown: !!pay, over: left > 0 && o.spentToday > share };
}
