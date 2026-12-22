// Savings goals: progress, pace and projection, and the split of a payday.
// Pure, no "@/" imports: `node src/lib/goals.test.ts` runs it. Dates are YYYY-MM-DD.

export type Deposit = { amount: number; date: string };
export type Progress = {
  saved: number; percent: number; left: number; reached: boolean;
  pace: number; // average per month over the last 3 months
  done: string | null; // YYYY-MM it's reached at this pace; null when there's no pace or it's more than 50 years away
  need: number | null; // per month to make the target date
  short: boolean; // the pace is below what the date needs
  late: boolean; // the target date has passed
};

const MONTH = 30.4375;
const days = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5;

export function progress(g: { target: number; starting?: number; target_date: string | null }, deposits: Deposit[], today: string): Progress {
  const saved = (g.starting ?? 0) + deposits.reduce((s, d) => s + d.amount, 0);
  const left = Math.max(0, g.target - saved), reached = left < 0.005;
  // The last 3 months, from the day after the same date 3 months ago, so a monthly deposit counts exactly 3 times.
  // Someone who began this month or last is averaged over the calendar months they have, not over 3.
  const [y, m, dd] = today.split("-").map(Number);
  const dim = (offset: number) => new Date(Date.UTC(y, m + offset, 0)).getUTCDate(); // days in the month that many away
  // The last day of a month goes back to a last day: the 28th of February to the 30th of November.
  const back = new Date(Date.UTC(y, m - 4, dd === dim(0) ? dim(-3) : Math.min(dd, dim(-3)))).toISOString().slice(0, 10);
  const recent = deposits.filter((d) => d.date > back && d.date <= today);
  const first = deposits.reduce((f, d) => (d.date < f ? d.date : f), today);
  const months = Math.min(3, (y - Number(first.slice(0, 4))) * 12 + m - Number(first.slice(5, 7)) + 1);
  const pace = recent.reduce((s, d) => s + d.amount, 0) / months;
  const wait = pace > 0 ? Math.ceil(left / pace) : Infinity;
  const done = !reached && wait <= 600 ? new Date(Date.UTC(y, m - 1 + wait, 1)).toISOString().slice(0, 7) : null;
  const late = !reached && !!g.target_date && g.target_date < today;
  const need = reached || !g.target_date || late ? null : left / Math.max(1, days(today, g.target_date) / MONTH);
  // Never says 100% before it's really there.
  const percent = reached ? 100 : Math.min(99, Math.floor((saved / g.target) * 100));
  return { saved, percent, left, reached, pace, done, need, short: need != null && pace < need * 0.99, late };
}

export const SPLIT = [
  { key: "needs", label: "Kebutuhan tetap" },
  { key: "family", label: "Kirim orang tua" },
  { key: "subscriptions", label: "Langganan" },
  { key: "savings", label: "Tabungan" },
  { key: "fun", label: "Jajan" },
] as const;
export type Split = Record<(typeof SPLIT)[number]["key"], number>;

/** Pay divided by percent, in round amounts (unit: 1000 for rupiah). What rounding leaves goes to the last line, so it adds up. */
export function splitPay(pay: number, split: Split, unit = 1) {
  const rows = SPLIT.map((s) => ({ ...s, percent: split[s.key], amount: Math.round((pay * split[s.key]) / 100 / unit) * unit }));
  // The last line with a share takes the rest: never money for something set to 0%.
  const last = [...rows].reverse().find((r) => r.percent > 0);
  if (last) last.amount += pay - rows.reduce((s, r) => s + r.amount, 0);
  return rows;
}

/** The latest pay in the last 10 days: income of at least half the usual month, so a small refund or bonus doesn't count. */
export function lastPay<T extends { date: string; amount: number }>(incomes: T[], usual: number | null, today: string): T | null {
  return [...incomes].filter((t) => -t.amount > 0 && days(t.date, today) >= 0 && days(t.date, today) <= 10 && -t.amount >= (usual ?? 0) / 2)
    .sort((a, b) => b.date.localeCompare(a.date) || a.amount - b.amount)[0] ?? null;
}
