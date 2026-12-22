// Run: node src/lib/goals.test.ts
import assert from "node:assert/strict";
import { lastPay, progress, splitPay } from "./goals.ts";

const today = "2026-12-22";
const g = { target: 50_000_000, target_date: "2028-09-01" };
const monthly = (amount: number, ...dates: string[]) => dates.map((date) => ({ amount, date }));

// 1.500.000 a month for 3 months.
let p = progress(g, monthly(1_500_000, "2026-10-26", "2026-11-26", "2026-12-20"), today);
assert.equal(p.saved, 4_500_000);
assert.equal(p.percent, 9);
assert.equal(p.left, 45_500_000);
assert.equal(p.pace, 1_500_000);
assert.equal(p.done, "2029-07", "31 months at this pace"); // 45,5 / 1,5 = 30,3
assert.ok(p.need! > 2_200_000 && p.need! < 2_260_000, `about 20,3 months left: ${p.need}`);
assert.ok(p.short);
// Enough each month: not short, and there before the date.
p = progress(g, monthly(2_500_000, "2026-10-26", "2026-11-26", "2026-12-20"), today);
assert.ok(!p.short && p.done! < "2028-09");

// Old deposits count as saved, not as pace. What was there before counts as saved only.
p = progress({ ...g, starting: 5_000_000 }, monthly(1_000_000, "2026-01-05", "2026-12-01"), today);
assert.equal(p.saved, 7_000_000);
assert.equal(Math.round(p.pace), 333_333);
// Began 2 weeks ago: one month, not three.
assert.equal(progress(g, monthly(900_000, "2026-12-08"), today).pace, 900_000);

// Payday itself: the 3 latest monthly deposits, not 4.
assert.equal(progress(g, monthly(500_000, "2026-09-26", "2026-10-26", "2026-11-26", "2026-12-26"), "2026-12-26").pace, 500_000);
assert.equal(progress(g, monthly(300_000, "2026-11-30", "2027-02-28", "2026-01-01"), "2027-02-28").pace, 100_000, "short month");

// Nothing yet: no made-up date.
p = progress(g, [], today);
assert.deepEqual([p.pace, p.done, p.percent, p.short], [0, null, 0, true]);
assert.equal(progress(g, monthly(10_000, "2026-12-01"), today).done, null, "centuries away");
// No date: nothing needed, never short.
p = progress({ target: 3_000_000, target_date: null }, monthly(1_000_000, "2026-12-01"), today);
assert.deepEqual([p.need, p.short, p.done], [null, false, "2027-02"]);

// Reached, and not a rupiah earlier.
p = progress({ target: 1_000_000, target_date: "2026-01-01" }, monthly(1_000_000, "2026-12-01"), today);
assert.deepEqual([p.reached, p.percent, p.left, p.need, p.short, p.late, p.done], [true, 100, 0, null, false, false, null]);
assert.equal(progress({ target: 1_000_000, target_date: null }, monthly(999_999, "2026-12-01"), today).percent, 99);
// The date passed.
p = progress({ target: 1_000_000, target_date: "2026-12-01" }, monthly(100_000, "2026-11-01"), today);
assert.deepEqual([p.late, p.need, p.short], [true, null, false]);
// A date days away asks for what's left, not more.
assert.equal(progress({ target: 1_000_000, target_date: "2026-12-25" }, [], today).need, 1_000_000);

const split = { needs: 40, family: 13, subscriptions: 5, savings: 25, fun: 17 };
const rows = splitPay(7_575_500, split, 1000);
assert.deepEqual(rows.map((r) => r.amount), [3_030_000, 985_000, 379_000, 1_894_000, 1_287_500]);
assert.equal(rows.reduce((s, r) => s + r.amount, 0), 7_575_500, "adds up to the pay");
const none = splitPay(7_575_500, { ...split, savings: 42, fun: 0 }, 1000);
assert.equal(none[4].amount, 0);
assert.equal(none.reduce((s, r) => s + r.amount, 0), 7_575_500);

const pay = { date: "2026-12-20", amount: -7_575_000 };
assert.equal(lastPay([pay, { date: "2026-12-21", amount: -50_000 }], 7_600_000, today), pay, "a small refund isn't pay");
assert.equal(lastPay([{ ...pay, date: "2026-12-01" }], 7_600_000, today), null);
assert.equal(lastPay([pay], null, today), pay, "the first pay ever");
console.log("goals: ok");
