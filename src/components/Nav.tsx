"use client";

import { ArrowLeftRight, ChartPie, Ellipsis, House, Landmark, MessageCircle, Monitor, Moon, Plus, Sun, Target } from "lucide-react";
import Link from "next/link";
import type { ComponentType } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAssistant } from "@/components/Assistant";
import { BookmarkButton, SavedList } from "@/components/Bookmarks";
import { useMoney } from "@/components/Money";
import { DonateLink, DonatePrompt } from "@/components/Donate";
import { QuickForm } from "@/components/QuickAdd";

// Spending holds Budgets and Recurring as tabs. More holds the rest: the Plan pages (Optimize, Bonuses, Cards) and connecting an AI.
// Debt has a page but no link to it. Every page keeps its own URL.
type Icon = ComponentType<{ size?: number; strokeWidth?: number }>;
const LINKS: { href: string; label: string; icon: Icon; phone?: false }[] = [
  { href: "/", label: "Beranda", icon: House },
  { href: "/spending", label: "Pengeluaran", icon: ChartPie },
  { href: "/transactions", label: "Transaksi", icon: ArrowLeftRight },
  { href: "/goals", label: "Target", icon: Target, phone: false }, // no room in the phone bar: these two are under Lainnya there
  { href: "/accounts", label: "Akun", icon: Landmark, phone: false },
  { href: "/more", label: "Lainnya", icon: Ellipsis },
];
const SPENDING = [{ href: "/spending", label: "Ringkasan" }, { href: "/budgets", label: "Budget" }, { href: "/recurring", label: "Langganan" }];
const PLAN = [{ href: "/plan", label: "Money plan" }, { href: "/optimize", label: "Optimize" }, { href: "/bonuses", label: "Bonuses" }, { href: "/cards", label: "Cards" }];
const under = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
const tabsOf = (path: string) => [SPENDING, PLAN].find((g) => g.some((t) => under(path, t.href)));
const sectionOf = (path: string) => (SPENDING.some((t) => under(path, t.href)) ? "/spending" : PLAN.some((t) => under(path, t.href)) ? "/more" : LINKS.find((l) => under(path, l.href))?.href ?? (under(path, "/connect-ai") || under(path, "/debt") ? "/more" : undefined));

const TITLES: Record<string, string> = {
  "/": "Beranda", "/transactions": "Transaksi", "/spending": "Pengeluaran", "/budgets": "Budget", "/recurring": "Langganan", "/goals": "Target menabung", "/plan": "Money plan",
  "/optimize": "Optimize", "/bonuses": "Bonuses", "/cards": "Cards", "/accounts": "Akun", "/accounts/add": "Tambah akun", "/settings": "Pengaturan", "/more": "Lainnya", "/debt": "Debt", "/connect-ai": "Hubungkan AI", "/go-live": "Use your real bank",
};

// Where the back arrow goes on a phone; none on the pages the tab bar opens.
export const backOf = (path: string) =>
  under(path, "/accounts") && path !== "/accounts" ? "/accounts" : under(path, "/transactions/rules") ? "/transactions"
    : ["/", "/transactions", "/more", ...SPENDING.map((t) => t.href)].includes(path) ? null : "/more";

export function Nav() {
  const path = usePathname();
  const assistant = useAssistant();
  const section = sectionOf(path);
  const [adding, setAdding] = useState(false);
  return (
    <>
    <nav className="flex flex-col gap-0.5" aria-label="Menu utama">
      <button type="button" onClick={() => setAdding(true)} className="mb-4 flex items-center justify-center gap-2 rounded-2xl bg-lcd text-lcd-ink px-3 py-2.5 text-[15px] font-semibold hover:brightness-95"><Plus size={18} strokeWidth={2.4} aria-hidden /> Catat cepat</button>
      {LINKS.map(({ href, label, icon: Icon }) => {
        const active = href === section;
        return (
          <Link
            key={href}
            href={href}
            prefetch // whole page, data included, so a click shows it at once (production only; dev never prefetches)
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 px-3 py-2 rounded-xl text-[14px] whitespace-nowrap transition-colors ${active ? "bg-surface text-ink font-semibold shadow-[var(--shadow-card)]" : "text-ink/75 hover:text-ink hover:bg-[var(--hover)]"}`}
          >
            <Icon size={18} strokeWidth={active ? 2 : 1.6} />
            {label}
          </Link>
        );
      })}
      <button
        onClick={assistant.toggle}
        aria-pressed={assistant.open}
        className={`mt-5 flex items-center gap-3 px-3 py-2 rounded-xl text-[14px] whitespace-nowrap border transition-colors ${assistant.open ? "bg-surface border-transparent font-medium" : "border-ink/15 text-ink/80 hover:text-ink hover:bg-[var(--hover)]"}`}
      >
        <MessageCircle size={18} strokeWidth={1.6} />
        <span className="flex-1 text-left">Tanya broke AI</span>
      </button>
      <DonateLink className="flex items-center gap-3 px-3 py-2 rounded-xl text-[14px] whitespace-nowrap text-ink/75 hover:text-ink hover:bg-[var(--hover)]" />
      <Suspense><SavedList /></Suspense>
    </nav>
    {adding && <QuickForm onClose={() => setAdding(false)} />}
    </>
  );
}

// The tab bar on top of Spending and Plan pages. Lives in the layout, so it stays put while a tab loads.
// cards: the Cards tab applies in the user's country (countries.ts).
export function SectionTabs({ cards = true }: { cards?: boolean }) {
  const path = usePathname();
  const tabs = tabsOf(path)?.filter((t) => cards || t.href !== "/cards");
  if (!tabs) return null;
  return (
    <nav data-tabs aria-label="Halaman terkait" className="pill-tabs mb-5 max-md:flex">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} prefetch aria-current={under(path, t.href) ? "page" : undefined} className={`pill-tab max-md:flex-1 max-md:!px-2 max-md:!py-2 ${under(path, t.href) ? "pill-tab-active" : ""}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

// The phone's tab bar: two pages, the + key under the thumb, two pages.
export function PhoneBar() {
  const section = sectionOf(usePathname());
  const here = section === "/accounts" || section === "/goals" ? "/more" : section;
  const [adding, setAdding] = useState(false);
  const tab = ({ href, label, icon: Icon }: (typeof LINKS)[number]) => {
    const on = href === here;
    return (
      <Link key={href} href={href} prefetch aria-current={on ? "page" : undefined} className={`flex flex-col items-center justify-center gap-1 min-h-[52px] text-[11px] leading-none select-none ${on ? "text-ink font-semibold" : "text-muted"}`}>
        <Icon size={23} strokeWidth={on ? 2.3 : 1.7} />
        {label}
      </Link>
    );
  };
  const tabs = LINKS.filter((l) => l.phone !== false);
  const order = [tabs[0], tabs[2], tabs[1], tabs[3]]; // Beranda, Transaksi, +, Pengeluaran, Lainnya
  return (
    <>
      <nav aria-label="Menu utama" className="fixed bottom-0 inset-x-0 z-30 md:hidden bg-surface border-t border-line grid grid-cols-5 items-center px-1 pt-1 pb-[max(4px,calc(env(safe-area-inset-bottom)-8px))]">
        {order.slice(0, 2).map(tab)}
        <button type="button" onClick={() => setAdding(true)} aria-label="Catat cepat" className="justify-self-center w-15 h-12 grid place-items-center !rounded-[18px] bg-lcd text-lcd-ink active:brightness-90"><Plus size={27} strokeWidth={2.4} aria-hidden /></button>
        {order.slice(2).map(tab)}
      </nav>
      {adding && <QuickForm onClose={() => setAdding(false)} />}
      <DonatePrompt />
    </>
  );
}

// Tells the server the browser's time zone, so "today" and "this month" match the user's clock. Refreshes once when it changes.
export function TimeZoneCookie() {
  const router = useRouter();
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz || document.cookie.split("; ").includes(`tz=${tz}`)) return;
    document.cookie = `tz=${tz}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }, [router]);
  return null;
}

// today (YYYY-MM-DD) comes from the server (user's time zone) so Home's "October 2026" renders the same on server and client.
export function PageTitle({ today }: { today: string }) {
  const path = usePathname();
  const { locale } = useMoney();
  const key = "/" + (path.split("/")[1] ?? "");
  const title = TITLES[path] ?? TITLES[key] ?? "";
  const month = new Date(today + "T00:00:00Z").toLocaleDateString(locale, { month: "long", timeZone: "UTC" });
  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <h1 className="text-[26px] leading-tight font-bold tracking-[-0.025em] truncate">{key === "/" ? <>{month} <span className="text-muted font-normal">{today.slice(0, 4)}</span></> : title}</h1>
      <span className="hidden md:block"><Suspense><BookmarkButton title={key === "/" ? "Beranda" : title} /></Suspense></span>
    </div>
  );
}

const THEMES = [["system", "Ikuti sistem", Monitor], ["light", "Terang", Sun], ["dark", "Gelap", Moon]] as const;

// System / Light / Dark. Saved in localStorage; layout.tsx applies it before paint.
export function ThemeToggle() {
  const [theme, setTheme] = useState("system");
  useEffect(() => setTheme(document.documentElement.dataset.theme ?? "system"), []);
  function pick(t: string) {
    setTheme(t);
    if (t === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    try {
      if (t === "system") localStorage.removeItem("theme");
      else localStorage.setItem("theme", t);
    } catch {}
  }
  return (
    <div role="radiogroup" aria-label="Tema" className="inline-flex gap-0.5 rounded-full border border-line p-0.5">
      {THEMES.map(([t, label, Icon]) => (
        <button
          key={t}
          role="radio"
          aria-checked={theme === t}
          aria-label={label}
          title={label}
          onClick={() => pick(t)}
          className={`p-1.5 rounded-full ${theme === t ? "bg-canvas text-ink" : "text-muted hover:text-ink"}`}
        >
          <Icon size={14} strokeWidth={1.8} />
        </button>
      ))}
    </div>
  );
}
