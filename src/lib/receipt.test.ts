// Run: node src/lib/receipt.test.ts
import assert from "node:assert/strict";
import { parseReceipt, readError, receiptPrompt } from "./receipt.ts";

const keys = ["FOOD_AND_DRINK", "GENERAL_MERCHANDISE"], today = "2026-12-22";
const read = (o: unknown) => parseReceipt(typeof o === "string" ? o : JSON.stringify(o), keys, today);

const ok = read('Ini hasilnya:\n```json\n{"merchant":" Warung  Bu Tini ","date":"2026-12-20","total":27500,"currency":"IDR","direction":"out","category":"FOOD_AND_DRINK","items":[{"name":"Nasi rames","qty":1,"price":20000},{"name":"","price":1}]}\n```')!;
assert.deepEqual(ok, { merchant: "Warung Bu Tini", date: "2026-12-20", total: 27500, currency: "IDR", direction: "out", category: "FOOD_AND_DRINK", items: [{ name: "Nasi rames", qty: 1, price: 20000 }] });

// Amounts written the Indonesian or the English way.
for (const [raw, want] of [["Rp25.000", 25000], ["25.000,50", 25000.5], ["1.250.000,00", 1250000], ["25,000", 25000], ["12.50", 12.5], ["", null], ["nol", null], [-5, null], [0, null], [1e15, null]] as const)
  assert.equal(read({ merchant: "x", total: raw })!.total, want, String(raw));

// Dates that can't be right are left for the person to fill in.
for (const d of ["2027-01-01", "2019-01-01", "2026-02-31", "20/12/2026", null]) assert.equal(read({ merchant: "x", date: d })!.date, null, String(d));

assert.equal(read({ merchant: "x", category: "RENT" })!.category, null, "only the categories offered");
assert.equal(read({ merchant: "x", direction: "in" })!.direction, "in");
assert.equal(read({ merchant: null, total: null, date: "2026-12-20" }), null, "no name and no total: unreadable");
assert.equal(read("I can't read this photo."), null);
assert.equal(read('{"merchant": "x"'), null);

assert.match(readError("\n\nToo many requests. Free models get busy, so try again in a minute.")!, /ramai/);
assert.equal(readError("Maaf, fotonya buram."), null);

const p = receiptPrompt([{ key: "FOOD_AND_DRINK", label: "Makan & Minum" }], today);
assert.ok(p.includes("FOOD_AND_DRINK (Makan & Minum)") && p.includes(today));
console.log("receipt: ok");
