import assert from "node:assert/strict";
import { pushHostOk, pushMessage } from "./push-message.ts";

const T = "2026-12-23", rp = (n: number) => `Rp${n}`;
const bill = { id: "n", name: "Netflix", amount: 54000, date: "2026-12-24" };
const food = (spent: number) => ({ id: "f", label: "Makan", budget: 1000, spent });

assert.equal(pushMessage({ bills: [], budgets: [food(500)] }, new Set(), T, rp), null);
let m = pushMessage({ bills: [bill], budgets: [] }, new Set(), T, rp)!;
assert.deepEqual([m.title, m.body, m.url], ["Netflix ditagih besok", "Rp54000", "/recurring"]);
assert.equal(pushMessage({ bills: [bill], budgets: [] }, new Set(m.keys), "2026-12-24", rp), null, "told yesterday, not again today");
m = pushMessage({ bills: [], budgets: [food(900)] }, new Set(), T, rp)!;
assert.deepEqual([m.title, m.body], ["Budget Makan hampir habis", "Sisa Rp100 bulan ini"]);
assert.match(pushMessage({ bills: [], budgets: [food(1200)] }, new Set(m.keys), T, rp)!.title, /terlewati/, "going over is told even after the first warning");
m = pushMessage({ bills: [bill], budgets: [food(1200)] }, new Set(), T, rp)!;
assert.deepEqual([m.title, m.url, m.keys.length, m.body.split("\n").length], ["2 hal perlu dilihat", "/", 2, 2]);

for (const ok of ["https://web.push.apple.com/abc", "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x"]) assert(pushHostOk(ok), ok);
for (const no of ["http://web.push.apple.com/x", "https://169.254.169.254/", "https://web.push.apple.com.evil.com/", "https://evil.com/web.push.apple.com", "https://web.push.apple.com:8443/", "x"]) assert(!pushHostOk(no), no);
console.log("push-message ok");
