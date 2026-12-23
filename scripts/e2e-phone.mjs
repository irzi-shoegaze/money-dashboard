// Phone checks as a throwaway user: quick add, safe to spend today, CSV and the daily notification run. Deletes the user after.
// Usage: node --env-file=.env.local scripts/e2e-phone.mjs [http://localhost:3000] [screenshot folder]. CHROME sets the browser.
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import puppeteer from "puppeteer-core";

const BASE = process.argv[2] ?? "http://localhost:3000", OUT = process.argv[3];
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, ref = new URL(url).hostname.split(".")[0];
const opts = { auth: { persistSession: false } };
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, opts);
const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
const email = `phone-${Date.now()}@broke.test`, password = randomBytes(18).toString("base64url");
const { user } = ok(await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { profile: { country: "ID", currency: "IDR", onboarding: "done" } } }));
const uid = user.id, day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const plus = (n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
let browser;
try {
  const [acct] = ok(await admin.from("accounts").insert({ user_id: uid, name: "BCA", type: "depository", subtype: "checking", current_balance: 3000000, manual: true }).select("id"));
  const [food] = ok(await admin.from("categories").select("id").eq("key", "FOOD_AND_DRINK").is("user_id", null));
  ok(await admin.from("budgets").insert({ user_id: uid, category_id: food.id, amount: 26000 }));
  ok(await admin.from("recurring").insert({ user_id: uid, plaid_stream_id: `test-${uid}`, account_id: acct.id, merchant_name: "Netflix", frequency: "MONTHLY", average_amount: 54000, last_amount: 54000, next_date: plus(1), is_income: false, active: true, status: "MATURE", user_state: "confirmed" }));

  const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, opts);
  const { session } = ok(await anon.auth.signInWithPassword({ email, password }));
  browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
  const page = await browser.newPage();
  const bad = [];
  page.on("pageerror", (e) => bad.push(String(e).slice(0, 300)));
  page.on("response", (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url().replace(/\?.*/, "")}`));
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.emulateTimezone("Asia/Jakarta");
  const host = new URL(BASE).hostname;
  await browser.setCookie({ name: `sb-${ref}-auth-token`, value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`, domain: host, path: "/" }, { name: "tz", value: "Asia/Jakarta", domain: host, path: "/" });
  const shot = (n) => OUT && page.screenshot({ path: `${OUT}/${n}.png` });
  const has = (t) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout: 15000 }, t);

  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await has("Aman dibelanjakan hari ini");
  await page.evaluate(() => document.querySelector("details summary")?.click());
  await shot("home");

  await page.tap('button[aria-label="Catat cepat"]');
  await page.waitForSelector("dialog input");
  assert(await page.evaluate(() => document.activeElement?.matches("dialog input")), "the cursor is in the box");
  await page.keyboard.type("kopi 25rb");
  await has("Makan & Minum");
  await shot("quick");
  await page.keyboard.press("Enter");
  await has("dicatat");
  let rows = ok(await admin.from("transactions").select("name, amount, date, category_id, account_id").eq("user_id", uid));
  assert.deepEqual(rows, [{ name: "Kopi", amount: 25000, date: day, category_id: food.id, account_id: acct.id }]);
  await page.waitForFunction(() => /2\.975\.000/.test(document.body.innerText), { timeout: 15000 });
  await shot("saved");
  console.log("quick add ok");

  const csv = await page.evaluate(() => fetch("/api/export").then((r) => r.text()));
  assert.match(csv, new RegExp(`${day},Kopi,25000,,IDR,Makan & Minum,BCA`));
  assert.equal((await fetch(BASE + "/api/export", { redirect: "manual" })).status, 307, "signed out: no file");
  console.log("csv ok");

  const facts = ok(await admin.rpc("push_facts", { u: uid, day }));
  assert.deepEqual(facts.bills.map((b) => [b.name, b.amount, b.date]), [["Netflix", 54000, plus(1)]]);
  assert.deepEqual(facts.budgets.map((b) => [b.budget, b.spent]), [[26000, 25000]]);
  const mine = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { ...opts, global: { headers: { Authorization: `Bearer ${session.access_token}` } } });
  assert((await mine.rpc("push_facts", { u: uid, day })).error, "a signed-in person can't call push_facts");
  for (const t of ["push_config", "push_devices", "push_sent"]) assert((await mine.from(t).select("*")).error, `${t} is closed to the browser`);
  const post = (endpoint) => page.evaluate((e) => fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: e, keys: { p256dh: "x", auth: "y" } }) }).then((r) => r.status), endpoint);
  assert.equal(await post("https://169.254.169.254/x"), 400, "only real push services");
  bad.splice(0, bad.length, ...bad.filter((b) => !/^400 .*\/api\/push$/.test(b)));
  assert.equal((await fetch(BASE + "/sw.js", { redirect: "manual" })).status, 200);
  console.log("push rules ok");

  await browser.defaultBrowserContext().overridePermissions(BASE, ["notifications"]);
  await page.goto(BASE + "/settings#notifications", { waitUntil: "networkidle0" });
  await has("Pengingat harian");
  await shot("notifications");
  const button = await page.$("::-p-text(Nyalakan notifikasi)");
  if (button) {
    await button.tap();
    await page.waitForFunction(() => /Aktif di perangkat ini|Gagal|gagal/.test(document.body.innerText), { timeout: 30000 }).catch(() => {});
    const devices = ok(await admin.from("push_devices").select("endpoint").eq("user_id", uid));
    console.log("this browser signed up:", devices.length ? `yes, ${new URL(devices[0].endpoint).hostname}` : "no (headless Chrome often can't)");
    await shot("notifications-on");
  } else console.log("notifications not offered:", await page.evaluate(() => Notification.permission));
  for (const p of ["/transactions", "/spending", "/accounts", "/more", "/goals", "/budgets", "/recurring"]) {
    await page.goto(BASE + p, { waitUntil: "networkidle0" });
    assert(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, innerWidth) <= 391), `${p} fits the screen`);
    await shot(p.slice(1));
  }
  console.log("page problems:", bad.length ? bad : "none");
} finally {
  await browser?.close();
  await admin.auth.admin.deleteUser(uid); // cascades to the user's rows
  console.log("test user deleted");
}
