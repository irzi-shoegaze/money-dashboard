import { EmptyBank } from "@/components/EmptyBank";
import { AskButton } from "@/components/Assistant";
import { BillAdvice, billName, CARD_NOTE, loadBills } from "@/components/BillsOnCards";
import { Merchant } from "@/components/Merchant";
import { CancelActions } from "@/components/CancelActions";
import { RecurringToggle } from "@/components/RecurringToggle";
import { SubscriptionAlerts } from "@/components/SubscriptionAlerts";
import { StateButton, SubscriptionEdit } from "@/components/SubscriptionEdit";
import { allRows, getUser, moneyByMonth, sumOf, today as userToday, typicalMonthly } from "@/lib/data";
import { dateLabel, dayLabel, FREQ_LABEL, FREQ_PER_MONTH, money, monthStart, ymd } from "@/lib/format";
import { isSubscription, percentOf, shareOf } from "@/lib/radar";
import { nextAfter, type Found } from "@/lib/recurring-find";
import { categoryOf, negotiable, subscriptionAlerts, type Charge } from "@/lib/subscriptions";

type Row = {
  id: string; merchant_name: string; custom_name: string | null; frequency: string; status: string | null;
  average_amount: number; last_amount: number | null; full_price: number | null; shared_by: number | null; my_share: number | null; home: number | null;
  last_date: string | null; next_date: string | null; is_income: boolean; active: boolean; user_state: string | null; stopped_at: string | null;
  category: { key: string; label: string; color: string; icon: string } | null; account: { currency: string | null } | null;
};
type Stream = Row & { name: string; next: string | null };
const DAYS: Record<string, number> = { WEEKLY: 7, BIWEEKLY: 14, SEMI_MONTHLY: 16, MONTHLY: 31, QUARTERLY: 92, ANNUALLY: 366 };
const RHYTHM = new Set(["WEEKLY", "BIWEEKLY", "MONTHLY", "QUARTERLY", "ANNUALLY"]);

// The subscription radar: what you subscribe to, your own cost per month, and that as a share of this month's income.
// Rent, utilities and money for family repeat too, but they sit in their own list and total.
export default async function Recurring() {
  const { supabase, user } = await getUser();
  const uid = user!.id;
  const now = await userToday();
  const today = ymd(now), month = ymd(monthStart(now));
  const since = ymd(new Date(now.getTime() - 400 * 864e5));
  // Own streams and charges only; a partner's shared recurring charges are not yours to pay or cancel.
  const [{ data, error }, cardBills, txns, monthRows, typical] = await Promise.all([
    supabase.from("recurring")
      .select("id, merchant_name, custom_name, frequency, status, average_amount, last_amount, full_price, shared_by, my_share, home:home_average, last_date, next_date, is_income, active, user_state, stopped_at, category:categories(key, label, color, icon), account:accounts(currency)")
      .eq("user_id", uid).or("status.neq.TOMBSTONED,user_state.eq.stopped,user_state.eq.not_subscription").order("next_date", { ascending: true, nullsFirst: false }),
    loadBills(),
    allRows<Charge & { logo_url: string | null }>((f, t) => supabase.from("transactions").select("merchant_name, name, amount, date, plaid_category, logo_url").eq("user_id", uid).gt("amount", 0).gte("date", since).order("id").range(f, t)),
    moneyByMonth(supabase, month),
    typicalMonthly(supabase, uid, today),
  ]);
  if (error) throw new Error(error.message);
  const streams: Stream[] = ((data ?? []) as unknown as Row[]).map((s) => ({
    ...s, name: s.custom_name || billName(s.merchant_name),
    next: s.next_date && s.next_date < today && RHYTHM.has(s.frequency) ? nextAfter(s.last_date ?? s.next_date, s.frequency as Found["frequency"], today) : s.next_date,
  })).sort((a, b) => (a.next ?? "9").localeCompare(b.next ?? "9"));
  if (!streams.length) {
    const { count } = await supabase.from("accounts").select("id", { count: "exact", head: true }).eq("user_id", uid).neq("type", "investment");
    if (!count) return <EmptyBank title="Lihat langganan dan tagihanmu" body="Catat atau impor transaksi. broke mencari pembayaran yang berulang, biayanya per bulan, dan kapan ditagih lagi." />;
  }

  const live = streams.filter((s) => s.active && s.status !== "TOMBSTONED");
  const subs = live.filter(isSubscription);
  const bills = live.filter((s) => !s.is_income && !isSubscription(s));
  const income = live.filter((s) => s.is_income);
  const off = streams.filter((s) => !s.is_income && !live.includes(s));
  const perMonth = (list: Stream[]) => sumOf(list, (s) => Number(s.home ?? 0) * (FREQ_PER_MONTH[s.frequency] ?? 0));
  const total = perMonth(subs);
  const noRate = subs.filter((s) => s.home == null);
  const earned = sumOf(monthRows, (r) => r.income), usual = typical?.income ?? 0;
  const percent = percentOf(total, earned), usualPercent = percentOf(total, usual);
  const monthName = dateLabel(today, { month: "long" });

  const logos = new Map(txns.flatMap((t) => (t.logo_url && t.merchant_name ? [[t.merchant_name, t.logo_url] as const] : [])));
  // Alerts know services by name, so they get the name you gave ("iCloud+", not "APPLE.COM/BILL").
  const alerts = subscriptionAlerts(live.map((s) => ({ ...s, merchant_name: s.custom_name || s.merchant_name, average_amount: Number(s.home ?? s.average_amount) })), txns);
  const advice = new Map(cardBills.items.map((x) => [x.r.id, x]));
  const switchable = cardBills.items.filter((x) => x.gainMine >= 1);
  const cardGain = switchable.reduce((t, x) => t + x.gainMine, 0);
  const state = user?.user_metadata?.profile?.state as string | undefined;

  const row = (s: Stream, kind: "sub" | "bill" | "income" | "off") => {
    const cur = s.account?.currency;
    const { shared, full, mine } = shareOf({ ...s, average_amount: Number(s.average_amount) });
    const late = kind === "sub" && s.last_date && (now.getTime() - Date.parse(s.last_date)) / 864e5 > (DAYS[s.frequency] ?? 31) * 1.5;
    const back = kind === "off" && s.user_state === "stopped" && s.stopped_at && s.last_date && s.last_date > s.stopped_at;
    return (
      <div key={s.id} data-stream={s.name} className={`row-hover flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 @lg:px-6 py-3.5 border-b border-line last:border-0 ${kind === "off" ? "text-muted" : ""}`}>
        <Merchant name={s.name} logo={logos.get(s.merchant_name)} color={s.category?.color} icon={s.category?.icon} />
        <div className="flex-1 min-w-0">
          <div className="truncate font-medium">{s.name}</div>
          <div className="text-xs text-muted">
            {kind === "off"
              ? s.user_state === "stopped" ? `Sudah berhenti${s.last_date ? `, terakhir ${dayLabel(s.last_date)}` : ""}` : s.user_state === "not_subscription" ? "Bukan langganan" : "Disembunyikan"
              : <>{FREQ_LABEL[s.frequency] ?? s.frequency}{s.next ? ` · berikutnya sekitar ${dayLabel(s.next)}` : ""}</>}
          </div>
          {shared && kind !== "off" && <div className="text-xs text-muted">Harga penuh {money(full, cur)}{(s.shared_by ?? 1) > 1 ? `, dibagi ${s.shared_by} orang` : ""}</div>}
          {late && <div className="text-xs text-bad">Tagihan terakhir {dayLabel(s.last_date!)}. Sudah berhenti?</div>}
          {back && <div className="text-xs text-bad">Masih ditagih {dayLabel(s.last_date!)}. Cek apakah benar sudah berhenti.</div>}
          {kind !== "off" && cardBills.country.cards && advice.has(s.id) && <div className="mt-1"><BillAdvice item={advice.get(s.id)!} money={cardBills.money} /></div>}
        </div>
        <span className={`tabular font-semibold ${s.is_income ? "text-good" : ""}`}>{money(mine, cur)}</span>
        <div className="flex gap-2 pl-12 @xl:pl-0 @xl:justify-end basis-full @xl:basis-auto">
          {kind === "sub" && <SubscriptionEdit id={s.id} name={s.name} bankName={billName(s.merchant_name)} full={full} sharedBy={s.shared_by ?? 1} myShare={s.my_share == null ? null : Number(s.my_share)} />}
          {(kind === "sub" || (kind === "bill" && cardBills.country.cards)) && <CancelActions stream={{ ...s, merchant_name: s.name, average_amount: mine }} kind={negotiable(s.merchant_name, categoryOf(s, txns))} state={state} />}
          {kind === "bill" && <StateButton id={s.id} state="confirmed" label="Ini langganan" done={`${s.name} masuk daftar langganan`} />}
          {kind === "off" && s.user_state ? <StateButton id={s.id} state="confirmed" label="Kembalikan" done={`${s.name} dikembalikan`} /> : kind !== "sub" && <RecurringToggle id={s.id} active={s.active} />}
        </div>
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-6 @5xl:grid-cols-[1.6fr_1fr] items-start">
      <div className="space-y-6">
        <SubscriptionAlerts alerts={alerts} />
        <Section title="Langganan aktif" rows={subs.map((s) => row(s, "sub"))} empty="Belum ada langganan. broke mengenalinya setelah tagihan yang sama berulang 3 kali. Kamu juga bisa menandainya sendiri: buka transaksinya di halaman Transaksi." />
        {!!bills.length && <Section title="Tagihan rutin lain" rows={bills.map((s) => row(s, "bill"))} />}
        {!!income.length && <Section title="Pemasukan rutin" rows={income.map((s) => row(s, "income"))} />}
        {!!off.length && (
          <details className="space-y-3">
            <summary className="section-label px-1 cursor-pointer">Berhenti atau disembunyikan ({off.length})</summary>
            <section className="card overflow-hidden mt-3">{off.map((s) => row(s, "off"))}</section>
          </details>
        )}
        <section className="rounded-[22px] bg-plum text-white p-6 space-y-3">
          <div className="text-lg font-semibold">Mau mengurangi langganan?</div>
          <p className="text-sm text-white/75">Tanya broke AI mana yang jarang kamu pakai dan cara menghentikannya.</p>
          <AskButton q="Langganan mana yang sebaiknya saya hentikan, dan bagaimana caranya?" className="inline-block bg-lcd text-lcd-ink rounded-full px-5 py-2.5 text-sm font-semibold">Tanya broke AI</AskButton>
        </section>
      </div>

      <div className="space-y-6 @5xl:order-none -order-1">
        <section className="card p-6">
          <div className="section-label">Langganan per bulan</div>
          <div className="figure mt-2" data-testid="subs-total">{money(Math.round(total))}</div>
          <p className="text-sm text-muted mt-1">dari {subs.length} langganan, hanya bagianmu</p>
          <p className="text-sm mt-3" data-testid="subs-percent">
            {percent != null
              ? <><span className="font-medium">{String(percent).replace(".", ",")}%</span> dari pemasukan {monthName} ({money(Math.round(earned))}).</>
              : <>Belum ada pemasukan di {monthName}.{usualPercent != null && <> Dibanding pemasukan biasanya ({money(Math.round(usual))}) sekitar <span className="font-medium">{String(usualPercent).replace(".", ",")}%</span>.</>}</>}
          </p>
          {!!noRate.length && <p className="text-xs text-muted mt-2">Belum termasuk {noRate.map((s) => s.name).join(", ")}, karena kursnya belum tersedia.</p>}
          {!!bills.length && <p className="text-sm text-muted mt-3 border-t border-line pt-3">Tagihan rutin lain {money(Math.round(perMonth(bills)))} per bulan.</p>}
        </section>
        {cardBills.country.cards && !!cardBills.items.length && (
          <section className="card p-6 space-y-2">
            <div className="section-label">Earn more on these</div>
            {cardGain >= 1
              ? <p>Paying {switchable.length === 1 ? "one of these" : `${switchable.length} of these`} with a card you already have earns about <span className="font-medium tabular">{cardBills.money(cardGain)} a year</span> back.</p>
              : <p>Nothing to switch to a card you already have.</p>}
            <p className="text-xs text-muted">{CARD_NOTE}</p>
          </section>
        )}
      </div>
    </div>
  );
}

function Section({ title, rows, empty }: { title: string; rows: React.ReactNode[]; empty?: string }) {
  return (
    <div className="space-y-3">
      <div className="section-label px-1">{title}</div>
      <section className="card overflow-hidden">{rows.length ? rows : <p className="px-6 py-5 text-sm text-muted">{empty}</p>}</section>
    </div>
  );
}
