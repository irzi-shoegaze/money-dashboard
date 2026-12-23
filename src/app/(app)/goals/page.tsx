import { ArchiveButton, DepositForm, DepositList, GoalForm, Untagged } from "@/components/Goals";
import { CategoryIcon } from "@/components/Icons";
import { PaySplit } from "@/components/PaySplit";
import { displayName, getUser, today as userToday, typicalMonthly } from "@/lib/data";
import { dateLabel, money, ymd } from "@/lib/format";
import { loadGoals, type GoalView } from "@/lib/goals-data";
import { recentPay } from "@/lib/pay-data";

const monthName = (ym: string) => dateLabel(`${ym}-01`, { month: "long", year: "numeric" });
const round = (n: number) => money(Math.ceil(n / 1000) * 1000);

// Savings goals: how far each is, when it's reached at the current pace, and what a target date asks per month.
export default async function Goals() {
  const { supabase, user } = await getUser();
  const uid = user!.id, today = ymd(await userToday());
  const [{ goals, alloc }, typical, { data: saved }] = await Promise.all([
    loadGoals(supabase, uid, today),
    typicalMonthly(supabase, uid, today),
    // Money put aside in the last 4 months that no goal has yet.
    supabase.from("transactions").select("id, name, merchant_name, custom_name, amount, date, category:categories!inner(key), goal_deposits(id)")
      .eq("user_id", uid).eq("ignored", false).eq("category.key", "SAVINGS").gt("amount", 0).gte("date", ymd(new Date(Date.parse(today) - 120 * 864e5)))
      .is("goal_deposits", null).order("date", { ascending: false }).limit(30),
  ]);
  const pay = await recentPay(supabase, uid, today, typical?.income ?? null);
  const live = goals.filter((g) => !g.archived_at), archived = goals.filter((g) => g.archived_at);
  const open = live.filter((g) => !g.progress.reached).map((g) => ({ id: g.id, name: g.name }));
  const untagged = (saved ?? []).map((t) => ({ id: t.id as string, name: displayName(t), amount: Number(t.amount), date: t.date as string }));

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-sm text-muted">Setoran ke target tidak dihitung sebagai pengeluaran.</p>
        <GoalForm primary />
      </div>
      {live.length
        ? <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2 items-start">{live.map((g) => <GoalCard key={g.id} g={g} />)}</div>
        : <section className="card p-10 text-center space-y-1"><div className="font-medium">Belum ada target</div><p className="text-sm text-muted">Buat target pertamamu, misalnya dana darurat atau biaya kursus.</p></section>}
      {!!untagged.length && !!open.length && <Untagged txns={untagged} goals={open} />}
      {alloc && <PaySplit key={JSON.stringify(alloc)} alloc={alloc} goals={open} pay={pay} usual={typical?.income ?? null} />}
      {!!archived.length && (
        <details>
          <summary className="section-label px-1 cursor-pointer">Arsip ({archived.length})</summary>
          <section className="card overflow-hidden mt-3">
            {archived.map((g) => (
              <div key={g.id} className="flex items-center gap-3 px-5 py-3 border-b border-line last:border-0">
                <CategoryIcon icon={g.icon} color={g.color} />
                <span className="flex-1 min-w-0"><span className="block truncate font-medium">{g.name}</span><span className="block text-xs text-muted">{money(g.progress.saved)} dari {money(g.target)}</span></span>
                <ArchiveButton id={g.id} name={g.name} archived />
              </div>
            ))}
          </section>
        </details>
      )}
    </div>
  );
}

function GoalCard({ g }: { g: GoalView }) {
  const p = g.progress;
  return (
    <section className="card p-5 space-y-4" data-goal={g.name}>
      <div className="flex items-start gap-3">
        <CategoryIcon icon={g.icon} color={g.color} size={40} />
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold break-words">{g.name}</h2>
          <p className="text-sm text-muted">{g.target_date ? `Target ${dateLabel(g.target_date, { day: "numeric", month: "long", year: "numeric" })}` : "Tanpa tanggal"}</p>
        </div>
        {p.reached && <span className="rounded-full bg-green-100 text-good text-xs font-medium px-2.5 py-1">Tercapai</span>}
        <GoalForm goal={{ id: g.id, name: g.name, target: g.target, starting: g.starting, target_date: g.target_date, icon: g.icon, color: g.color, note: g.note, archived_at: g.archived_at, count: g.deposits.length }} />
      </div>
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[28px] leading-tight font-bold tabular tracking-[-0.03em]">{money(p.saved)}</span>
          <span className="tabular font-medium">{p.percent}%</span>
        </div>
        <div className="h-2.5 rounded-full bg-line overflow-hidden" role="progressbar" aria-label={`Progres ${g.name}`} aria-valuenow={p.percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full" style={{ width: `${p.percent}%`, background: g.color }} />
        </div>
        <p className="text-sm text-muted">dari {money(g.target)}{p.reached ? "" : `, kurang ${money(p.left)}`}</p>
      </div>
      {!p.reached && (
        <div className="text-sm space-y-1">
          <p>{p.pace > 0
            ? <>Rata-rata setoran {money(Math.round(p.pace))} per bulan. {p.done ? `Tercapai sekitar ${monthName(p.done)}.` : "Dengan setoran segini masih lebih dari 50 tahun."}</>
            : "Belum ada setoran 3 bulan terakhir, jadi belum bisa diperkirakan kapan tercapai."}</p>
          {p.need != null && <p>Perlu {round(p.need)} per bulan supaya tepat waktu.</p>}
          {p.need != null && (p.short
            ? <p className="rounded-xl bg-amber-50 px-3 py-2" data-testid="short">Setoranmu kurang {round(p.need - p.pace)} per bulan. Tambah setoran atau mundurkan tanggalnya.</p>
            : <p className="text-good">Setoranmu cukup untuk tanggal itu.</p>)}
          {p.late && <p className="rounded-xl bg-amber-50 px-3 py-2">Tanggal targetnya sudah lewat. Atur tanggal baru.</p>}
        </div>
      )}
      {g.note && <p className="text-sm text-muted">{g.note}</p>}
      <div className="flex flex-wrap gap-2">
        {!p.reached && <DepositForm goal={{ id: g.id, name: g.name }} />}
        {p.reached && <ArchiveButton id={g.id} name={g.name} archived={false} />}
      </div>
      {!!g.deposits.length && <DepositList deposits={g.deposits} />}
    </section>
  );
}
