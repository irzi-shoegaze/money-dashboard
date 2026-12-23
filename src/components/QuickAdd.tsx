"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Dropdown } from "@/components/Dropdown";
import { Modal } from "@/components/Modal";
import { useMoney } from "@/components/Money";
import { categoryOptions } from "@/components/RuleForm";
import { toast } from "@/components/Toast";
import type { Category } from "@/lib/data";
import { parseQuick } from "@/lib/quick";
import { findRecurring, NEW_CASH, saveManual } from "@/lib/save-manual";
import { createClient } from "@/utils/supabase/client";

type Acct = { id: string; name: string; custom_name: string | null; manual: boolean };
type Data = { accounts: Acct[]; cats: Category[]; past: Map<string, string> }; // past: name -> the category you gave it last time
const LAST = "quick-account";
const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

async function load(): Promise<Data> {
  const sb = createClient();
  const uid = (await sb.auth.getSession()).data.session?.user.id ?? "";
  const [a, c, t] = await Promise.all([
    sb.from("accounts").select("id, name, custom_name, manual").eq("user_id", uid).neq("type", "investment").order("name"),
    sb.from("categories").select("id, key, label, icon, color, kind, hidden").order("label"),
    sb.from("transactions").select("name, merchant_name, custom_name, category_id").eq("user_id", uid).not("category_id", "is", null).order("date", { ascending: false }).limit(500),
  ]);
  if (a.error || c.error) throw new Error("load");
  const past = new Map<string, string>();
  for (const r of t.data ?? []) for (const n of [r.custom_name, r.merchant_name, r.name]) if (n && !past.has(n.toLowerCase())) past.set(n.toLowerCase(), r.category_id);
  return { accounts: a.data as Acct[], cats: c.data as Category[], past };
}

/** The + button: type "kopi 25rb", check the line under it, save. On a phone it floats above the menu; on a computer it's in the sidebar. */
export function QuickAdd() {
  const [open, setOpen] = useState(false);
  const show = () => setOpen(true);
  return (
    <>
      <button type="button" onClick={show} className="hidden md:inline-flex btn-primary items-center justify-center gap-1.5 mx-2"><Plus size={16} aria-hidden /> Catat cepat</button>
      <button type="button" onClick={show} aria-label="Catat cepat" className="md:hidden fixed z-30 right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] size-14 grid place-items-center !rounded-full bg-ink text-on-ink shadow-[0_8px_20px_-6px_#00000066]"><Plus size={26} aria-hidden /></button>
      {open && <QuickForm onClose={() => setOpen(false)} />}
    </>
  );
}

function QuickForm({ onClose }: { onClose: () => void }) {
  const { money, dayLabel, currency } = useMoney();
  const router = useRouter();
  const [text, setText] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string | null>(null); // a category chosen by hand wins over the guess
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Loads once, when the sheet opens. Typing doesn't wait for it.
  useEffect(() => { load().then(setData, () => setFailed(true)); }, []);

  const q = useMemo(() => parseQuick(text, today(), currency === "IDR"), [text, currency]);
  const accounts = data?.accounts ?? [];
  const last = typeof localStorage === "undefined" ? null : localStorage.getItem(LAST);
  const account = chosen ?? (accounts.find((a) => a.id === last) ?? accounts.find((a) => a.manual) ?? accounts[0])?.id ?? NEW_CASH;
  const guess = useMemo(() => {
    if (!q || !data) return "";
    const said = ` ${text.toLowerCase()} `;
    const known = data.past.get(q.name.toLowerCase());
    // Money in never lands in a spending category, or the other way round, because the name was used before.
    if (known && data.cats.some((c) => c.id === known && (c.kind === "transfer" || (c.kind === "income") === !q.out))) return known;
    return (data.cats.find((c) => !c.hidden && (c.kind === "income") === !q.out && said.includes(` ${c.label.toLowerCase()} `)) ?? data.cats.find((c) => c.key === q.key))?.id ?? "";
  }, [q, data, text]);
  const category = picked ?? guess;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!q) return setErr("Tulis nama dan jumlahnya, misalnya kopi 25rb.");
    if (!data || busy) return;
    const name = q.name || data.cats.find((c) => c.id === category)?.label || (q.out ? "Pengeluaran" : "Pemasukan");
    setBusy(true);
    setErr("");
    const r = await saveManual({ account, date: q.date, amount: q.amount, out: q.out, name, category: category || null }).catch(() => ({ error: "Gagal menyimpan. Periksa koneksimu." }));
    setBusy(false);
    if ("error" in r) return setErr(r.error);
    try { localStorage.setItem(LAST, r.account); } catch { /* private mode */ }
    onClose();
    router.refresh();
    toast(`${name} ${money(q.amount)} dicatat`, async () => {
      const { error } = await createClient().from("transactions").delete().eq("id", r.id);
      if (error) return toast("Gagal mengurungkan. Hapus dari halaman Transaksi.");
      router.refresh();
    });
    findRecurring();
  }

  return (
    <Modal label="Catat cepat" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1.5">
          <span className="card-title">Catat cepat</span>
          <input data-autofocus value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} placeholder="kopi 25rb" autoComplete="off" autoCapitalize="none" enterKeyHint="done" className="select !text-lg" />
        </label>
        {q ? (
          <div aria-live="polite">
            <p className="text-2xl font-semibold tabular tracking-[-0.02em]">{money(q.amount)}</p>
            <p className="text-sm text-muted">{q.out ? "Uang keluar" : "Uang masuk"}{q.name ? ` · ${q.name}` : ""} · {q.date === today() ? "Hari ini" : dayLabel(q.date)}</p>
          </div>
        ) : <p className="text-sm text-muted">Contoh: bensin 50rb kemarin, gaji 5jt, makan siang 32.000.</p>}
        {failed ? <p role="alert" className="text-sm text-bad">Gagal memuat akunmu. Tutup lalu coba lagi.</p> : (
          <div className="grid grid-cols-2 gap-3">
            <Dropdown label="Kategori" value={category} onChange={setPicked} placeholder="Tanpa kategori" options={categoryOptions(data?.cats ?? [], category)} searchable />
            <Dropdown label="Akun" value={account} onChange={setChosen} placeholder="Akun" options={[...accounts.map((a) => ({ value: a.id, label: a.custom_name || a.name })), ...(accounts.some((a) => /^(tunai|cash)$/i.test(a.custom_name || a.name)) ? [] : [{ value: NEW_CASH, label: "Tunai", hint: "Membuat akun tunai" }])]} />
          </div>
        )}
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
        <button disabled={busy || !data} className="btn-primary w-full !py-2.5">{busy ? "Menyimpan..." : "Simpan"}</button>
      </form>
    </Modal>
  );
}
