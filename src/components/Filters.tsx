"use client";

import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Dropdown } from "@/components/Dropdown";
import { CategoryIcon } from "@/components/Icons";
import { RangePicker } from "@/components/RangePicker";

type Opt = { id: string; label: string; icon?: string; color?: string };

// Filters apply on change (search after a short pause), and the URL keeps them so back/refresh work.
export function Filters({ categories, accounts, tags = [], today }: { categories: Opt[]; accounts: Opt[]; tags?: string[]; today: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [pending, start] = useTransition();

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("limit");
    start(() => router.replace(`${path}?${next}`, { scroll: false }));
  };

  useEffect(() => {
    if (q === (params.get("q") ?? "")) return;
    const t = setTimeout(() => update("q", q), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const from = params.get("from") ?? "", to = params.get("to") ?? "";
  const [custom, setCustom] = useState(!!(from || to));
  const dates = (a: string, b: string, range = "") => {
    const next = new URLSearchParams(params);
    for (const [k, v] of [["from", a], ["to", b], ["range", range]]) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("limit");
    start(() => router.replace(`${path}?${next}`, { scroll: false }));
  };

  const active = ["q", "range", "from", "to", "category", "account", "tag"].some((k) => params.get(k));

  return (
    <div className="space-y-3 relative z-20">
    <div className={`relative z-20 md:bg-surface md:shadow-[var(--shadow-card)] md:!rounded-full flex flex-col md:flex-row md:items-center gap-3 md:gap-1 md:px-3 md:py-2 transition-opacity ${pending ? "opacity-70" : ""}`}>
      <label className="flex items-center gap-2.5 md:flex-1 min-w-48 px-4 md:px-3 max-md:h-12 max-md:bg-surface rounded-2xl md:rounded-full focus-within:ring-2 focus-within:ring-brand/60">
        <Search size={18} className="text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama toko atau orang" aria-label="Cari transaksi" className="flex-1 min-w-0 outline-none focus-visible:outline-none text-sm bg-transparent py-1.5" />
      </label>
      <div className="scroll-x gap-2 md:gap-1 max-md:[&>div]:bg-surface max-md:[&>div]:rounded-full max-md:[&>div]:min-h-10">
      <Dropdown
        label="Rentang tanggal"
        value={custom ? "custom" : params.get("range") ?? ""}
        onChange={(v) => {
          setCustom(v === "custom");
          if (v !== "custom") dates("", "", v);
        }}
        options={[
          { value: "", label: "Semua tanggal" },
          { value: "30", label: "30 hari terakhir" },
          { value: "90", label: "90 hari terakhir" },
          { value: "365", label: "Setahun terakhir" },
          { value: "custom", label: "Pilih tanggal" },
        ]}
      />
      <Dropdown
        label="Kategori"
        searchable
        value={params.get("category") ?? ""}
        onChange={(v) => update("category", v)}
        options={[{ value: "", label: "Semua kategori" }, ...categories.map((c) => ({ value: c.id, label: c.label, icon: <CategoryIcon icon={c.icon} color={c.color} size={22} /> }))]}
      />
      <Dropdown
        label="Akun"
        value={params.get("account") ?? ""}
        onChange={(v) => update("account", v)}
        options={[{ value: "", label: "Semua akun" }, ...accounts.map((a) => ({ value: a.id, label: a.label }))]}
      />
      {!!tags.length && (
        <Dropdown
          label="Tags"
          searchable
          value={params.get("tag") ?? ""}
          onChange={(v) => update("tag", v)}
          options={[{ value: "", label: "Semua tag" }, ...tags.map((t) => ({ value: t, label: t }))]}
        />
      )}
      {active && (
        <button
          onClick={() => {
            setQ("");
            setCustom(false);
            start(() => router.replace(path, { scroll: false }));
          }}
          className="filter flex items-center gap-1 text-muted"
        >
          <X size={14} /> Hapus filter
        </button>
      )}
      </div>
    </div>
    {custom && (
      <section className="card px-5 py-4">
        <RangePicker key={`${from}|${to}`} from={from} to={to} today={today} onApply={(a, b) => dates(a, b)} />
      </section>
    )}
    </div>
  );
}
