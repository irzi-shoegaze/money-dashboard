import assert from "node:assert/strict";
import { toCsv } from "./export.ts";
import { applyMapping, guessMapping, readTable } from "./statement.ts";

const r = { date: "2026-12-23", amount: 25000, my_amount: null, currency: null, name: "Kopi", note: null, tags: [], ignored: false, category: { label: "Makan & Minum" }, account: { name: "Tunai", custom_name: null } };
const csv = toCsv([r, { ...r, name: 'Toko "A", B', amount: -5000, note: "=HYPERLINK(1)", tags: ["a", "b"], ignored: true }], "IDR");
const lines = csv.split("\r\n");
assert(csv.startsWith("\uFEFFTanggal,"));
assert.equal(lines[1], "2026-12-23,Kopi,25000,,IDR,Makan & Minum,Tunai,,,,");
assert.equal(lines[2], `2026-12-23,"Toko ""A"", B",,5000,IDR,Makan & Minum,Tunai,a; b,'=HYPERLINK(1),,ya`);

// broke's own statement import reads the file back.
const t = readTable(csv.slice(1));
const back = applyMapping(t, guessMapping(t, "id-ID"), "id-ID").rows;
assert.deepEqual(back.map((x) => [x.date, x.name, x.amount]), [["2026-12-23", "Kopi", 25000], ["2026-12-23", 'Toko "A", B', -5000]]);
console.log("export ok");
