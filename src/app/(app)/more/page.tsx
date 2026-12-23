import { Bell, ChevronRight, Compass, Landmark, Settings, Sparkles, Target, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { DonateLink } from "@/components/Donate";

type Row = { href: string; label: string; what: string; icon: LucideIcon };
const GROUPS: { title: string; rows: Row[] }[] = [
  { title: "Uangmu", rows: [
    { href: "/goals", label: "Target menabung", what: "Kemajuan tiap target dan pembagian gaji", icon: Target },
    { href: "/accounts", label: "Akun", what: "Saldo rekening, tunai, dan tabungan", icon: Landmark },
    { href: "/plan", label: "Money plan", what: "Langkah berikutnya untuk uangmu", icon: Compass },
  ] },
  { title: "Aplikasi", rows: [
    { href: "/settings#notifications", label: "Notifikasi", what: "Pengingat tagihan dan budget", icon: Bell },
    { href: "/connect-ai", label: "Hubungkan AI", what: "Untuk tanya jawab dan baca struk", icon: Sparkles },
    { href: "/settings", label: "Pengaturan", what: "Profil, bank, tampilan, dan data", icon: Settings },
  ] },
];

// What isn't in the main menu. Debt is left out on purpose.
export default function More() {
  return (
    <div className="max-w-2xl space-y-6">
      {GROUPS.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="section-label px-1">{g.title}</h2>
          <div className="card overflow-hidden">
            {g.rows.map(({ href, label, what, icon: Icon }) => (
              <Link key={href} href={href} prefetch className="group row-hover flex items-center gap-4 pl-5">
                <Icon size={22} strokeWidth={1.7} className="shrink-0" />
                <span className="flex-1 min-w-0 flex items-center gap-3 py-3.5 pr-4 border-b border-line group-last:border-0">
                  <span className="flex-1 min-w-0"><span className="block font-medium">{label}</span><span className="block text-[13px] text-muted">{what}</span></span>
                  <ChevronRight size={18} className="text-muted shrink-0" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      {/* The sidebar has this link too; on a phone, this is the only place. */}
      <DonateLink className="card-link flex items-center gap-4 px-5 py-4 font-medium [&_svg]:size-[22px]" />
    </div>
  );
}
