// Run: node src/lib/radar.test.ts
import assert from "node:assert/strict";
import { isSubscription, myAmount, percentOf, shareOf } from "./radar.ts";

// You pay 85.000 for the family, four people: a quarter is yours.
const family = { full_price: 85000, shared_by: 4, average_amount: 85000, last_amount: 85000 };
assert.deepEqual(shareOf(family), { shared: true, full: 85000, mine: 21250 });
assert.equal(myAmount(85000, family), 21250);
// You pay the organiser only your part: it already is your share.
assert.equal(myAmount(21250, { ...family, average_amount: 21250, last_amount: 21250 }), null);
// The price went up: the same part of the new price.
assert.equal(myAmount(100000, family), 25000);
// An own amount wins over an even split.
assert.equal(shareOf({ ...family, my_share: 30000 }).mine, 30000);
assert.equal(myAmount(85000, { ...family, my_share: 30000 }), 30000);
assert.equal(myAmount(85000, { ...family, my_share: 0 }), 0, "others pay all of it");
// Not shared.
assert.equal(myAmount(349000, { average_amount: 349000 }), null);
assert.equal(shareOf({ average_amount: 349000, shared_by: 1 }).mine, 349000);

const s = (key: string | null, user_state: string | null = null, is_income = false) => isSubscription({ is_income, user_state, category: key ? { key } : null });
assert.ok(s("SUBSCRIPTIONS") && s("ENTERTAINMENT") && s(null));
assert.ok(!s("RENT_AND_UTILITIES") && !s("FAMILY_SUPPORT") && !s("SAVINGS") && !s("SUBSCRIPTIONS", null, true));
assert.ok(s("RENT_AND_UTILITIES", "confirmed"), "you said it is one");

assert.equal(percentOf(385250, 7500000), 5.1);
assert.equal(percentOf(1500000, 7500000), 20);
assert.equal(percentOf(100, 0), null);
console.log("radar: ok");
