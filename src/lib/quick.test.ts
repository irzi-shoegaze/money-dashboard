import assert from "node:assert/strict";
import { parseQuick } from "./quick.ts";

const T = "2026-03-01";
const p = (s: string) => parseQuick(s, T);
const amount = (s: string) => p(s)?.amount;

assert.deepEqual(p("kopi 25rb"), { name: "Kopi", amount: 25000, out: true, date: T, key: "FOOD_AND_DRINK" });
for (const [s, n] of [["kopi 25", 25000], ["kopi 25k", 25000], ["kopi 25 ribu", 25000], ["kopi 25.000", 25000], ["kopi Rp25.000,00", 25000], ["kopi rp 25000", 25000], ["25rb kopi", 25000],
  ["hp 1,5jt", 1500000], ["hp 1.5 juta", 1500000], ["hp 1.500.000", 1500000], ["hp 1 juta 500 ribu", 1500000], ["bakso 12,5rb", 12500], ["parkir 2000", 2000]] as const) assert.equal(amount(s), n, s);

assert.deepEqual([p("telur 2 kg 30rb")!.amount, p("telur 2 kg 30rb")!.name], [30000, "Telur 2 kg"], "the quantity stays in the name");
assert.equal(p("beli kopi 25rb")!.name, "Kopi");
assert.deepEqual([p("bensin 50rb kemarin")!.date, p("bensin 50rb kemarin")!.name], ["2026-02-28", "Bensin"]);
assert.equal(p("bensin 50rb kemarin lusa")!.date, "2026-02-27");
assert.deepEqual([p("bensin 3 hari lalu 50rb")!.date, amount("bensin 3 hari lalu 50rb")], ["2026-02-26", 50000]);
assert.equal(p("makan tadi siang 20rb")!.name, "Makan");
assert.deepEqual([p("gaji 5jt")!.out, p("gaji 5jt")!.key], [false, "INCOME"]);
assert.deepEqual([p("transfer andi masuk 100rb")!.out, p("transfer andi masuk 100rb")!.name], [false, "Transfer andi"]);
assert.equal(p("jual buku +50rb")!.out, false);
assert.equal(p("kirim orang tua 500rb")!.key, "FAMILY_SUPPORT");
assert.equal(p("sesuatu 10rb")!.key, null, "no guess rather than a wrong one");
assert.equal(p("7eleven 20rb")!.name, "7eleven", "digits inside a name stay");
assert.equal(p("20rb")!.name, "");
for (const s of ["", "kopi", "kopi 0", "kemarin"]) assert.equal(p(s), null, s);
assert.equal(parseQuick("coffee 4.50", T, false)!.amount, 4.5);
assert.equal(parseQuick("coffee 4", T, false)!.amount, 4, "only rupiah reads 4 as thousands");
console.log("quick ok");
