// The made-up bank for someone in Indonesia: a BNI account and cash, about three months of pay, kos, money sent home,
// three subscriptions and everyday QRIS spending in rupiah. Same shape and rules as demo.ts (seeded, dated back from
// today, positive = money out). No bills are listed: broke's own finder has to spot them. Pure, no "@/" imports.
import type { DemoAccount, DemoTxn } from "./demo.ts";

const ACCOUNTS: DemoAccount[] = [
  { key: "bni", name: "BNI Taplus", type: "depository", subtype: "checking", mask: "4021", balance: 2_845_000 },
  { key: "tunai", name: "Tunai", type: "depository", subtype: "cash", mask: "", balance: 185_000 },
];
const day = (d: Date) => d.toISOString().slice(0, 10);

export function demoBankId(today: string) {
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const between = (lo: number, hi: number, step = 500) => Math.round((lo + rand() * (hi - lo)) / step) * step;
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const days = Array.from({ length: 96 }, (_, i) => day(new Date(Date.parse(`${today}T00:00:00Z`) - (95 - i) * 864e5)));
  const txns: DemoTxn[] = [];
  const add = (account: string, date: string, amount: number, name: string, category: string) =>
    txns.push({ key: `${txns.length}`, account, date, amount, name, category });
  for (const d of days) {
    const dom = d.slice(8), dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    // Overtime makes the pay different each month.
    if (dom === "25") add("bni", d, -between(7_000_000, 8_000_000, 25_000), "Gaji PT Maju Bersama", "INCOME");
    if (dom === "26") add("bni", d, 1_000_000, "Transfer Ibu", "FAMILY_SUPPORT");
    if (dom === "26") add("bni", d, 500_000, "Setor tabungan", "SAVINGS");
    if (dom === "01") add("bni", d, 1_350_000, "Kosan Pak Hadi", "RENT_AND_UTILITIES");
    if (dom === "05") add("bni", d, 100_000, "Token listrik PLN", "RENT_AND_UTILITIES");
    if (dom === "08") add("bni", d, 349_000, "Claude Pro", "SUBSCRIPTIONS");
    if (dom === "12") add("bni", d, 85_000, "Apple Music Family", "SUBSCRIPTIONS");
    if (dom === "18") add("bni", d, 15_000, "iCloud+", "SUBSCRIPTIONS");
    if (rand() < 0.85) add(rand() < 0.7 ? "bni" : "tunai", d, between(12_000, 35_000), pick(["Warung Bu Tini", "Warteg Bahari", "Nasi Goreng Pak Kumis"]), "FOOD_AND_DRINK");
    if (dow === 6) add("bni", d, between(20_000, 45_000), pick(["Kopi Kenangan", "Mie Gacoan"]), "FOOD_AND_DRINK");
    if (dow === 0 || dow === 3) add("bni", d, between(25_000, 120_000), pick(["Indomaret", "Alfamart"]), "GENERAL_MERCHANDISE");
    if (dow === 1) add("bni", d, between(30_000, 50_000, 5000), "SPBU Pertamina", "TRANSPORTATION");
    if (dow === 5 && rand() < 0.5) add("bni", d, between(12_000, 30_000), "Gojek", "TRANSPORTATION");
  }
  add("bni", days[50], 275_000, "Apotek K24", "MEDICAL");
  add("bni", days[72], 90_000, "CGV Cinemas", "ENTERTAINMENT");
  txns.sort((a, b) => a.date.localeCompare(b.date));
  return { accounts: ACCOUNTS, txns, streams: [] };
}
