import assert from "node:assert/strict";
import { safeToday } from "./safe-today.ts";

const a = (type: string, subtype: string, current_balance: number, included = true) => ({ type, subtype, current_balance, included });
const s = (merchant_name: string, frequency: string, average_amount: number, next_date: string, is_income = false) => ({ merchant_name, frequency, average_amount, next_date, is_income });
const base = { accts: [a("depository", "checking", 3000)], streams: [], goals: [], spentToday: 0, today: "2026-12-22" };

let r = safeToday(base)!;
assert.deepEqual([r.safe, r.days, r.until, r.payKnown], [300, 10, "2027-01-01", false], "no pay date: to the end of the month");

r = safeToday({ ...base, streams: [s("Gaji", "MONTHLY", 5000, "2026-12-27", true), s("Les", "WEEKLY", 50, "2026-12-23", true)] })!;
assert.deepEqual([r.days, r.payKnown, r.safe], [5, true, 600], "the main pay sets payday");

r = safeToday({ ...base, accts: [a("depository", "checking", 3000), a("depository", "savings", 9000), a("credit", "credit card", 500), a("depository", "cash", 100, false)] })!;
assert.equal(r.left, 2500, "savings and hidden accounts don't count; card debt comes off");

r = safeToday({ ...base, streams: [s("Galon", "WEEKLY", 100, "2026-12-22"), s("Kos", "MONTHLY", 700, "2027-01-01")] })!;
assert.equal(r.bills, 200, "a weekly bill counts each time, one due on payday doesn't");

r = safeToday({ ...base, goals: [{ need: 1000, deposits: [{ amount: 400, date: "2026-12-02" }, { amount: 900, date: "2026-11-02" }] }, { need: null, deposits: [] }] })!;
assert.equal(r.goals, 600);
assert.equal(safeToday({ ...base, goals: [{ need: 100, deposits: [{ amount: 400, date: "2026-12-02" }] }] })!.goals, 0);

// 3000 this morning, 100 spent: 2900 left now.
r = safeToday({ ...base, accts: [a("depository", "checking", 2900)], spentToday: 100 })!;
assert.deepEqual([r.safe, r.over], [200, false], "today's spending comes off today");
r = safeToday({ ...base, accts: [a("depository", "checking", 2500)], spentToday: 500 })!;
assert.deepEqual([r.safe, r.over], [0, true]);

r = safeToday({ ...base, streams: [s("Kos", "MONTHLY", 4000, "2026-12-25")] })!;
assert.deepEqual([r.safe, r.left, r.over], [0, -1000, false]);
assert.equal(safeToday({ ...base, accts: [a("depository", "savings", 9)] }), null);
assert.equal(safeToday({ ...base, accts: [a("depository", "checking", 33333)], unit: 1000 })!.safe, 3000, "rounded down");
console.log("safe-today ok");
