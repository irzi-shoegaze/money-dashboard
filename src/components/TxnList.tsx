import Link from "next/link";
import { Merchant } from "@/components/Merchant";
import { displayName, type Txn } from "@/lib/data";
import { dateLabel, homeCurrency, money, signed } from "@/lib/format";
import { pairTransfers } from "@/lib/transfers";

const fullDate = (iso: string) => dateLabel(iso, { month: "short", day: "numeric", year: "numeric" });

// Transactions grouped under a grey date band with that day's spend total (left out when the day mixes currencies).
// today: the user's date. A row dated after it (Plaid dates in UTC) goes under today, never under a future day.
export function TxnList({ txns, today }: { txns: Txn[]; today: string }) {
  const days = new Map<string, Txn[]>();
  const pairs = pairTransfers(txns); // a card payment shows once, on the account it left
  for (const t of txns.filter((x) => !pairs.hidden.has(x.id))) {
    const d = t.date > today ? today : t.date;
    days.set(d, [...(days.get(d) ?? []), t]);
  }
  const home = homeCurrency();
  const curOf = (list: Txn[]) => { const c = new Set(list.map((t) => t.currency ?? home)); return c.size === 1 ? [...c][0] : null; };
  return (
    <div className="pb-2">
      {[...days].map(([date, list]) => (
        <div key={date}>
          <div className="flex justify-between px-4 @lg:px-6 pt-4 pb-1 text-[13px] text-muted">
            <span className="font-medium">{fullDate(date)}</span>
            {curOf(list) && <span className="tabular">{money(list.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0), curOf(list))}</span>}
          </div>
          {list.map((t) => (
            <Link key={t.id} href={`/transactions?q=${encodeURIComponent(displayName(t))}`} className="flex items-center gap-3 px-4 @lg:px-6 py-2.5 row-hover group">
              <Merchant name={displayName(t)} logo={t.logo_url} color={t.category?.color} icon={t.category?.icon} />
              <span className="flex-1 min-w-0"><span className="block truncate font-medium">{displayName(t)}{t.pending && <span className="text-xs text-muted"> · Tertunda</span>}{pairs.to.has(t.id) && <span className="text-xs text-muted"> · Ke {pairs.to.get(t.id)}</span>}</span><span className="block truncate text-[13px] text-muted">{t.category?.label ?? "Tanpa kategori"}</span></span>
              <span className={`text-right tabular font-semibold whitespace-nowrap ${t.amount < 0 ? "text-good" : ""}`}>{signed(t.amount, t.currency)}</span>
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}
