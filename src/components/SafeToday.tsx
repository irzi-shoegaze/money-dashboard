import Link from "next/link";
import { dateLabel, money0 } from "@/lib/format";
import type { safeToday } from "@/lib/safe-today";

// The number for today on broke's own LCD, like checking the credit left on an old phone. One block per day until pay.
export function SafeToday({ s }: { s: NonNullable<ReturnType<typeof safeToday>> }) {
  const until = s.payKnown ? `gajian ${dateLabel(s.until, { day: "numeric", month: "long" })}` : "akhir bulan";
  const rows = [["Saldo bank & tunai", s.cash], ["Tagihan kartu", -s.cards], [`Tagihan sampai ${until}`, -s.bills], ["Setoran target bulan ini", -s.goals]] as const;
  return (
    <section className="lcd rounded-[28px] p-5 @md:p-6">
      <h2 className="text-[15px] font-medium">Aman dibelanjakan hari ini</h2>
      <p className="mt-1 text-[clamp(2.5rem,12.5cqw,3.5rem)] leading-[1.05] font-bold tabular tracking-[-0.035em]">{money0(s.safe)}</p>
      <div className="mt-5 flex gap-[3px]" aria-hidden>
        {Array.from({ length: Math.min(s.days, 31) }, (_, i) => <span key={i} className={`h-3 flex-1 max-w-6 rounded-[3px] ${i ? "bg-[var(--lcd-dim)]" : "bg-[var(--lcd-ink)]"}`} />)}
      </div>
      <p className="mt-2.5 text-[15px] text-[var(--lcd-muted)]">
        {s.left < 0 ? `Saldomu kurang ${money0(-s.left)} untuk tagihan dan target sampai ${until}.`
          : s.over ? `Jatah hari ini sudah lewat. Sisa ${money0(s.left)} untuk ${s.days} hari, sampai ${until}.`
          : `Sisa ${money0(s.left)} untuk ${s.days} hari, sampai ${until}.`}
      </p>
      <details className="group mt-3 -mb-2 text-[15px]">
        <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden w-fit py-2 font-medium underline decoration-[var(--lcd-dim)] underline-offset-4"><span className="group-open:hidden">Lihat hitungannya</span><span className="hidden group-open:inline">Tutup hitungan</span></summary>
        <dl className="pt-2 pb-2 space-y-2">
          {rows.filter(([, n], i) => i === 0 || n).map(([label, n]) => <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd className="tabular whitespace-nowrap">{money0(n)}</dd></div>)}
          <div className="flex justify-between gap-3 border-t border-[var(--lcd-dim)] pt-2 font-semibold"><dt>Sisa</dt><dd className="tabular whitespace-nowrap">{money0(s.left)}</dd></div>
        </dl>
        <p className="pb-2 text-sm text-[var(--lcd-muted)]">Dibagi {s.days} hari, lalu dikurangi belanja hari ini. Tabungan tidak ikut dihitung. Kalau saldonya meleset, perbaiki di <Link href="/accounts" className="underline underline-offset-2">Akun</Link>.{!s.payKnown && " Tanggal gajian belum diketahui, jadi dihitung sampai akhir bulan."}</p>
      </details>
    </section>
  );
}
