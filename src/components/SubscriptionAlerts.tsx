import { dateLabel, money } from "@/lib/format";
import type { Alert } from "@/lib/subscriptions";

const GROUP: Record<string, string> = { music: "musik", video: "video", "cloud storage": "penyimpanan cloud" };
const short = (iso: string) => dateLabel(iso, { month: "short", day: "numeric" });

// ["Spotify", "Apple Music", "Spotify"] -> "Spotify (2), Apple Music"
const counted = (names: string[]) =>
  [...new Set(names)].map((n) => { const k = names.filter((x) => x === n).length; return k > 1 ? `${n} (${k})` : n; }).join(", ");

export function SubscriptionAlerts({ alerts }: { alerts: Alert[] }) {
  if (!alerts.length) return null;
  return (
    <div className="space-y-3">
      <div className="section-label px-1">Perlu dicek</div>
      <section className="card overflow-hidden">
        {alerts.map((a, i) => (
          <div key={i} className="flex items-start gap-3 px-6 py-4 border-b border-line last:border-0">
            <span className="mt-1.5 size-2 rounded-full bg-bad shrink-0" />
            {a.kind === "price_hike" ? (
              <p className="text-sm">
                <span className="font-medium">{a.merchant} naik</span> dari <span className="tabular">{money(a.from)}</span> jadi{" "}
                <span className="tabular font-medium">{money(a.to)}</span> pada {short(a.date)}. Selisihnya <span className="tabular">{money(a.to - a.from)}</span> tiap tagihan.
              </p>
            ) : (
              <p className="text-sm">
                <span className="font-medium">Kamu punya {a.merchants.length} langganan {GROUP[a.group] ?? a.group}</span>
                {a.same ? "" : `: ${counted(a.merchants)}`}. Totalnya <span className="tabular font-medium">{money(a.monthly)}</span> per bulan.
              </p>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
