import Link from "next/link";
import { dateLabel, money0 } from "@/lib/format";
import type { safeToday } from "@/lib/safe-today";

// One number for today, and the sum behind it for anyone who wants to check it.
export function SafeToday({ s }: { s: NonNullable<ReturnType<typeof safeToday>> }) {
  const until = s.payKnown ? `gajian ${dateLabel(s.until, { day: "numeric", month: "long" })}` : "akhir bulan";
  const rows = [["Saldo bank & tunai", s.cash], ["Tagihan kartu", -s.cards], [`Tagihan sampai ${until}`, -s.bills], ["Setoran target bulan ini", -s.goals]] as const;
  return (
    <section className="card p-5 space-y-2">
      <span className="block text-sm text-muted">Aman dibelanjakan hari ini</span>
      <p className="text-3xl font-semibold tabular tracking-[-0.02em]">{money0(s.safe)}</p>
      <p className="text-sm text-muted">
        {s.left < 0 ? `Saldomu kurang ${money0(-s.left)} untuk tagihan dan target sampai ${until}.`
          : s.over ? `Jatah hari ini sudah lewat. Sisa ${money0(s.left)} untuk ${s.days} hari, sampai ${until}.`
          : `Sisa ${money0(s.left)} untuk ${s.days} hari, sampai ${until}.`}
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted hover:text-ink w-fit py-1">Cara menghitung</summary>
        <dl className="pt-2 space-y-1.5">
          {rows.filter(([, n], i) => i === 0 || n).map(([label, n]) => <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd className="tabular">{money0(n)}</dd></div>)}
          <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-medium"><dt>Sisa</dt><dd className="tabular">{money0(s.left)}</dd></div>
        </dl>
        <p className="pt-2 text-muted">Dibagi {s.days} hari, lalu dikurangi belanja hari ini. Tabungan tidak ikut dihitung. Kalau saldonya meleset, perbaiki di <Link href="/accounts" className="underline underline-offset-2">Akun</Link>.{!s.payKnown && " Tanggal gajian belum diketahui, jadi dihitung sampai akhir bulan."}</p>
      </details>
    </section>
  );
}
