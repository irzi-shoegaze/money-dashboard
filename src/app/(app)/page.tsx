import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { loadGoals } from "@/lib/goals-data";
import { recentPay } from "@/lib/pay-data";
import { cache, Suspense } from "react";
import { CategoryCheck, type Checks } from "@/components/CategoryCheck";
import { CountryBanner } from "@/components/CountryPicker";
import { EmptyBank } from "@/components/EmptyBank";
import { GoLiveCard } from "@/components/GoLiveCard";
import { Merchant } from "@/components/Merchant";
import { PayFound } from "@/components/PayFound";
import { PayQuestion } from "@/components/PayQuestion";
import { ReceiptCapture } from "@/components/ReceiptCapture";
import { PaySplit } from "@/components/PaySplit";
import { SafeToday } from "@/components/SafeToday";
import { SyncButton } from "@/components/PlaidButtons";
import { TxnList } from "@/components/TxnList";
import { WeekCard } from "@/components/WeekCard";
import { categories, getUser, moneyByMonth, spendByDay, today, typicalMonthly, TXN_SELECT, withAccountNames, type Txn } from "@/lib/data";
import { dateLabel, moneyUnit, money0, monthStart, ymd } from "@/lib/format";
import { ladder } from "@/lib/plan";
import { myPlanFacts } from "@/lib/plan-facts";
import { payGuess } from "@/lib/pay";
import { safeToday } from "@/lib/safe-today";
import type { Stream } from "@/lib/insights";
import { moneyPicture } from "@/lib/steps";
import { fetchChecks } from "@/lib/unsure";

// "Is this right?", collapsed to one line, only when a category waits to be checked. It streams, so it never holds the page.
async function HomeCheck({ checks }: { checks: Promise<Checks> }) {
  const c = await checks;
  return c.total > 0 ? <CategoryCheck initial={c} closed /> : null;
}

// Pay the bank filed as something else (lib/pay.ts). Streams in beside the rest.
async function PayCheck({ uid, today, notPay }: { uid: string; today: string; notPay: string[] }) {
  const { supabase } = await getUser();
  const since = ymd(new Date(Date.parse(today) - 90 * 864e5));
  const { data } = await supabase.from("transactions").select("date, amount, name, merchant_name, custom_name, category:categories(id, key, label, kind)")
    .eq("user_id", uid).eq("ignored", false).lt("amount", -200 * moneyUnit()).gte("date", since).limit(500);
  type R = { date: string; amount: number; name: string; merchant_name: string | null; custom_name: string | null; category: { key: string; label: string; kind: string } | null };
  const rows = (data ?? []) as unknown as R[];
  const name = (r: R) => r.merchant_name ?? r.name;
  const pay = payGuess(rows.map((r) => ({ name: name(r), date: r.date, amount: Number(r.amount), kind: r.category?.kind ?? null })), notPay, moneyUnit());
  if (!pay) return null;
  const { data: income } = await supabase.from("categories").select("id").eq("key", "INCOME").is("user_id", null).maybeSingle();
  if (!income) return null;
  const filedAs = rows.find((r) => name(r) === pay.name)?.category?.label ?? "kategori lain";
  return <PayFound pay={pay} filedAs={filedAs} incomeId={income.id as string} notPay={notPay} />;
}

// The one question broke needs answered when no pay has been recorded. Streams in: the plan facts are the slow part.
async function AskPay({ profile }: { profile: Record<string, unknown> }) {
  if (ladder(await myPlanFacts()).spare != null) return null;
  return <section className="card p-5 space-y-3"><p className="font-medium">Berapa gajimu?</p><PayQuestion profile={profile} /></section>;
}

// Two cards read the goals; they load once.
const goalsOf = cache(async (uid: string, today: string) => loadGoals((await getUser()).supabase, uid, today));

type Balance = { type: string; subtype: string | null; current_balance: number | null; included: boolean };
async function Safe({ uid, today, accts }: { uid: string; today: string; accts: Balance[] }) {
  const { supabase } = await getUser();
  const [{ data: streams, error }, { goals }, spent] = await Promise.all([
    supabase.from("recurring").select("merchant_name, frequency, average_amount:home_average, next_date, is_income").eq("user_id", uid).eq("active", true).neq("status", "TOMBSTONED"),
    goalsOf(uid, today),
    spendByDay(supabase, today, today),
  ]);
  if (error) throw new Error(error.message);
  const s = safeToday({
    accts, today, unit: moneyUnit(), spentToday: spent.reduce((n, d) => n + d.spend, 0),
    streams: ((streams ?? []) as unknown as Stream[]).map((x) => ({ ...x, average_amount: Number(x.average_amount) })),
    goals: goals.filter((g) => !g.archived_at).map((g) => ({ need: g.progress.need, deposits: g.deposits })),
  });
  return s && <SafeToday s={s} />;
}

// Payday: how to split it. Then the goals, each with how far it is.
async function Goals({ uid, today }: { uid: string; today: string }) {
  const { supabase } = await getUser();
  const [{ goals, alloc }, typical] = await Promise.all([goalsOf(uid, today), typicalMonthly(supabase, uid, today)]);
  const pay = await recentPay(supabase, uid, today, typical?.income ?? null);
  const live = goals.filter((g) => !g.archived_at);
  return (
    <>
      {alloc && pay && alloc.hidden_txn !== pay.id && <PaySplit key={JSON.stringify(alloc)} alloc={alloc} goals={live.filter((g) => !g.progress.reached).map((g) => ({ id: g.id, name: g.name }))} pay={pay} usual={null} closable />}
      {!!live.length && (
        <Card title="Target menabung" href="/goals">
          <ul className="mt-3 space-y-4 text-[15px]">
            {live.slice(0, 3).map((g) => (
              <li key={g.id} className="space-y-1.5">
                <div className="flex justify-between gap-3"><span className="truncate">{g.name}</span><span className="tabular font-semibold shrink-0">{g.progress.percent}%</span></div>
                <div className="h-2 rounded-full bg-line overflow-hidden" aria-hidden><div className="h-full rounded-full" style={{ width: `${g.progress.percent}%`, background: g.color }} /></div>
                <p className="text-[13px] text-muted tabular">{money0(g.progress.saved)} dari {money0(g.target)}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

// Home is for a glance: what you have, what went out this month, what's coming up, what you spent last.
// The working pages (Spending, Budgets, Money plan) are one click away.
export default async function Dashboard() {
  const { supabase, user } = await getUser();
  const uid = user!.id;
  const profile = user?.user_metadata?.profile;
  const now = await today(); // the user's date at UTC midnight: read it with getUTC* and ymd
  const day = ymd(now), soon = ymd(new Date(now.getTime() + 14 * 864e5));
  const checks = (fetchChecks(supabase, uid, day) as Promise<Checks>).catch(() => ({ rows: [], total: 0 })); // starts now, beside the queries below

  // Own rows only: an account a partner shares is on the Accounts page, not in your totals.
  const [{ data: recent }, { data: accounts }, { data: noRate }, { data: bills }, rows, cats] = await Promise.all([
    supabase.from("transactions").select(TXN_SELECT).eq("user_id", uid).order("date", { ascending: false }).order("id").limit(5),
    supabase.from("accounts").select("id, name, custom_name, mask, type, subtype, current_balance:home_balance, included").eq("user_id", uid).order("name"),
    supabase.rpc("fx_missing"),
    supabase.from("recurring").select("id, merchant_name, custom_name, logo_url, average_amount:home_average, next_date").eq("user_id", uid).eq("active", true).eq("is_income", false).neq("status", "TOMBSTONED").gte("next_date", day).lte("next_date", soon).order("next_date").limit(4),
    moneyByMonth(supabase, ymd(monthStart(now))),
    categories(),
  ]);

  const own = (accounts ?? []).filter((a) => a.type !== "investment").map((a) => ({ id: a.id as string, label: `${a.custom_name || a.name}${a.mask ? ` ··${a.mask}` : ""}` }));
  if (!accounts?.length) return <EmptyBank><ReceiptCapture accounts={[]} cats={cats} primary /><Link href="/transactions" className="text-sm underline underline-offset-2">Catat transaksi</Link></EmptyBank>;

  const txns = withAccountNames((recent ?? []) as unknown as Txn[]);
  type Acct = { type: string; subtype: string | null };
  const bal = (pred: (a: Acct) => boolean) => {
    const list = accounts.filter((a) => a.included && pred(a));
    return list.length ? list.reduce((s, a) => s + Number(a.current_balance ?? 0), 0) : null;
  };
  const owed = bal((a) => a.type === "credit" || a.type === "loan");
  const pots = [
    { label: "Bank & tunai", value: bal((a) => a.type === "depository" && a.subtype !== "savings") },
    { label: "Tabungan", value: bal((a) => a.type === "depository" && a.subtype === "savings") },
    { label: "Investasi", value: bal((a) => a.type === "investment") },
    { label: "Tagihan kartu & utang", value: owed == null ? null : -Math.abs(owed) },
  ].filter((t) => t.value != null);

  const pic = moneyPicture(rows, cats, ymd(monthStart(now)).slice(0, 7), null);
  const monthName = dateLabel(day, { month: "long" });

  return (
    <div className="space-y-4 md:space-y-5 max-w-5xl">
      <GoLiveCard country={profile?.country} userId={user?.id} />
      {!profile?.country && <CountryBanner profile={profile ?? {}} />}
      {!!noRate?.length && <p className="card px-5 py-3 text-sm text-muted">Total belum termasuk uang dalam {(noRate as string[]).join(", ")}, karena kursnya belum tersedia.</p>}

      <Suspense fallback={<div className="lcd opacity-40 rounded-[28px] h-56" aria-hidden />}><Safe uid={uid} today={day} accts={accounts as unknown as Balance[]} /></Suspense>

      <ReceiptCapture accounts={own} cats={cats} queueOnly />
      <Suspense fallback={null}><PayCheck uid={uid} today={day} notPay={(user?.user_metadata?.not_pay as string[] | undefined) ?? []} /></Suspense>
      <Suspense fallback={null}><AskPay profile={profile ?? {}} /></Suspense>
      <Suspense fallback={null}><HomeCheck checks={checks} /></Suspense>

      <div className="grid grid-cols-1 gap-4 md:gap-5 @3xl:grid-cols-2 @3xl:[&>*:last-child:nth-child(odd)]:col-span-2">
        <Card title="Uangmu" href="/accounts">
          <dl className="mt-1">
            {pots.map((t) => (
              <div key={t.label} className="flex items-baseline justify-between gap-3 py-2.5 border-b border-line last:border-0 last:pb-0">
                <dt className="text-[15px] text-muted">{t.label}</dt>
                <dd className={`text-[17px] font-semibold tabular whitespace-nowrap ${t.value! < 0 ? "text-bad" : ""}`}>{money0(t.value!)}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card title="Tagihan berikutnya" href="/recurring">
          {bills?.length ? (
            <ul className="mt-1">
              {bills.map((b) => {
                const name = ((b.custom_name || b.merchant_name) as string).replace(/\s*\(\s*\)\s*$/, "");
                return (
                  <li key={b.id as string} className="flex items-center gap-3 py-2.5 border-b border-line last:border-0 last:pb-0">
                    <Merchant name={name} logo={b.logo_url as string | null} />
                    <span className="flex-1 min-w-0"><span className="block truncate font-medium">{name}</span><span className="block text-[13px] text-muted">{when(b.next_date as string, day)}</span></span>
                    <span className="tabular font-semibold whitespace-nowrap">{money0(Number(b.average_amount))}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-2 text-[15px] text-muted">Tidak ada tagihan 2 minggu ke depan.</p>}
        </Card>

        <Card title={`Keluar di ${monthName}`} href="/spending">
          <p className="mt-1 text-[28px] leading-tight font-bold tabular tracking-[-0.03em]">{money0(pic.spent)}</p>
          {pic.spent > 0 ? (
            <>
              <div className="mt-3 flex h-3 gap-[3px]" aria-hidden>
                {pic.slices.map((s) => <div key={s.label} className="rounded-[3px] min-w-1" style={{ width: `${(s.amount / pic.spent) * 100}%`, background: s.color }} />)}
              </div>
              <ul className="mt-3 space-y-2 text-[15px]">
                {pic.slices.slice(0, 4).map((s) => (
                  <li key={s.label} className="flex justify-between gap-3">
                    <span className="flex items-center gap-2.5 min-w-0"><span className="size-2.5 rounded-[3px] shrink-0" style={{ background: s.color }} /><span className="truncate">{s.label}</span></span>
                    <span className="tabular text-muted whitespace-nowrap">{money0(s.amount)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="mt-1 text-[15px] text-muted">Belum ada pengeluaran bulan ini.</p>}
        </Card>

        <Suspense fallback={null}><Goals uid={uid} today={day} /></Suspense>
        <WeekCard />
      </div>

      <section>
        <div className="flex items-center justify-between gap-3 px-1 pt-3 pb-2">
          <h2 className="section-label">Transaksi terakhir</h2>
          <span className="flex items-center gap-4"><SyncButton subtle /><Link href="/transactions" className="text-[15px] text-muted hover:text-ink py-1">Lihat semua</Link></span>
        </div>
        <div className="card overflow-hidden">{txns.length ? <TxnList txns={txns} today={day} /> : <p className="p-5 text-[15px] text-muted">Belum ada transaksi.</p>}</div>
      </section>
    </div>
  );
}

function Card({ title, href, children }: { title: string; href: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="section-label">{title}</h2>
        <Link href={href} aria-label={`${title}, lihat semua`} className="-m-2 p-2 grid place-items-center rounded-full text-muted hover:text-ink"><ChevronRight size={20} /></Link>
      </div>
      {children}
    </section>
  );
}

// "Besok", "3 hari lagi": how soon matters more than the date.
function when(date: string, today: string) {
  const n = Math.round((Date.parse(date) - Date.parse(today)) / 864e5);
  const d = dateLabel(date, { day: "numeric", month: "short" });
  return n <= 0 ? "Hari ini" : n === 1 ? `Besok, ${d}` : `${n} hari lagi, ${d}`;
}
