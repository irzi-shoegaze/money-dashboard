"use client";

import { Pencil, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dropdown } from "@/components/Dropdown";
import { CategoryIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { useMoney } from "@/components/Money";
import { toast } from "@/components/Toast";
import type { Goal, GoalView } from "@/lib/goals-data";
import { createClient } from "@/utils/supabase/client";

const ICONS = ["savings", "travel", "home", "transport", "family", "health", "shopping", "entertainment", "services", "other"];
const COLORS = ["#6d5ae6", "#0ea5a4", "#2563eb", "#16a34a", "#f59e0b", "#ef4444", "#ec4899", "#475569"];
const localToday = () => new Date().toLocaleDateString("en-CA");

// Typed amounts: grouped as you type in rupiah, as elsewhere in the app.
function useAmount() {
  const { typed, parseAmount, currency } = useMoney();
  return {
    edit: (s: string) => (currency === "IDR" ? typed(s) : s),
    read: (s: string) => Math.abs(currency === "IDR" ? Number(s.replace(/\D/g, "")) : parseAmount(s)) || 0,
    show: (n: number) => (currency === "IDR" ? typed(String(Math.round(n))) : String(n)),
  };
}
const Head = ({ title, onClose }: { title: string; onClose: () => void }) => (
  <div className="flex items-center justify-between">
    <div className="card-title">{title}</div>
    <button type="button" aria-label="Tutup" onClick={onClose} className="p-2 -mr-2 rounded-full hover:bg-[var(--hover)]"><X size={18} /></button>
  </div>
);

/** Create or edit a goal. Deleting asks once more, since its deposits go with it. */
export function GoalForm({ goal, primary = false }: { goal?: Goal & { count: number }; primary?: boolean }) {
  const router = useRouter();
  const { edit, read, show } = useAmount();
  const start = { name: goal?.name ?? "", target: goal ? show(goal.target) : "", starting: goal?.starting ? show(goal.starting) : "", date: goal?.target_date ?? "", icon: goal?.icon ?? "savings", color: goal?.color ?? COLORS[0], note: goal?.note ?? "" };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState("");
  const show_ = () => { setF(start); setErr(""); setSure(false); setOpen(true); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const target = read(f.target);
    if (!f.name.trim()) return setErr("Isi nama targetnya dulu.");
    if (!target) return setErr("Isi jumlah targetnya dulu.");
    setBusy(true); setErr("");
    const row = { name: f.name.trim(), target, starting: read(f.starting), target_date: f.date || null, icon: f.icon, color: f.color, note: f.note.trim() || null };
    const db = createClient().from("savings_goals");
    const { data, error } = goal ? await db.update(row).eq("id", goal.id).select("id") : await db.insert(row).select("id");
    setBusy(false);
    if (error || !data?.length) return setErr("Gagal menyimpan. Coba lagi.");
    setOpen(false);
    toast(`${row.name} disimpan`);
    router.refresh();
  }
  async function remove() {
    if (!sure) return setSure(true);
    setBusy(true);
    const { data, error } = await createClient().from("savings_goals").delete().eq("id", goal!.id).select("id");
    setBusy(false);
    if (error || !data?.length) return setErr("Gagal menghapus. Coba lagi.");
    setOpen(false);
    toast(`${goal!.name} dihapus`);
    router.refresh();
  }
  return (
    <>
      {goal
        ? <button type="button" onClick={show_} aria-label={`Ubah ${goal.name}`} title="Ubah" className="p-2.5 rounded-full text-muted hover:text-ink hover:bg-[var(--hover)]"><Pencil size={16} /></button>
        : <button type="button" onClick={show_} className={`${primary ? "btn-primary" : "btn"} inline-flex items-center gap-1.5`}><Plus size={15} /> Target baru</button>}
      {open && (
        <Modal label={goal ? `Ubah ${goal.name}` : "Target baru"} onClose={() => setOpen(false)}>
          <form onSubmit={save} className="space-y-4">
            <Head title={goal ? "Ubah target" : "Target baru"} onClose={() => setOpen(false)} />
            <label className="block space-y-1.5"><span className="text-sm font-medium">Nama</span>
              <input data-autofocus name="goal-name" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="mis. Dana darurat" className="select" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5"><span className="text-sm font-medium">Jumlah target</span>
                <input name="goal-target" inputMode="decimal" value={f.target} onChange={(e) => setF({ ...f, target: edit(e.target.value) })} placeholder="0" className="select tabular" /></label>
              <label className="block space-y-1.5"><span className="text-sm font-medium">Tanggal <span className="text-muted font-normal">(opsional)</span></span>
                <input name="goal-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className="select tabular !px-2" /></label>
            </div>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Sudah terkumpul sebelumnya <span className="text-muted font-normal">(opsional)</span></span>
              <input name="goal-starting" inputMode="decimal" value={f.starting} onChange={(e) => setF({ ...f, starting: edit(e.target.value) })} placeholder="0" className="select tabular" />
              <span className="block text-xs text-muted">Masuk ke progres, tapi tidak dihitung sebagai setoran bulanan.</span></label>
            <div className="space-y-1.5" role="radiogroup" aria-label="Ikon">
              <span className="block text-sm font-medium">Ikon</span>
              <div className="flex flex-wrap gap-1.5">
                {ICONS.map((i) => <button key={i} type="button" role="radio" aria-checked={f.icon === i} aria-label={`Ikon ${i}`} onClick={() => setF({ ...f, icon: i })} className={`p-1 rounded-xl border-2 ${f.icon === i ? "border-ink" : "border-transparent"}`}><CategoryIcon icon={i} color={f.color} size={30} /></button>)}
              </div>
            </div>
            <div className="space-y-1.5" role="radiogroup" aria-label="Warna">
              <span className="block text-sm font-medium">Warna</span>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c, i) => <button key={c} type="button" role="radio" aria-checked={f.color === c} aria-label={`Warna ${i + 1}`} onClick={() => setF({ ...f, color: c })} className={`size-8 rounded-full border-2 border-surface ${f.color === c ? "outline-2 outline-ink" : ""}`} style={{ background: c }} />)}
              </div>
            </div>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Catatan <span className="text-muted font-normal">(opsional)</span></span>
              <input value={f.note} maxLength={500} onChange={(e) => setF({ ...f, note: e.target.value })} className="select" /></label>
            {err && <p role="alert" className="text-sm text-bad">{err}</p>}
            <button disabled={busy} className="btn-primary w-full !py-2.5">{busy ? "Menyimpan..." : "Simpan"}</button>
            {goal && (
              <div className="space-y-2 border-t border-line pt-4">
                {sure && <p className="text-sm">Hapus target ini{goal.count ? ` dan ${goal.count} catatan setorannya` : ""}? Transaksinya tetap ada.</p>}
                <button type="button" disabled={busy} onClick={remove} className="btn text-sm text-bad">{sure ? "Ya, hapus" : "Hapus target"}</button>
              </div>
            )}
          </form>
        </Modal>
      )}
    </>
  );
}

/** A deposit typed in by hand, for money moved outside broke. */
export function DepositForm({ goal }: { goal: { id: string; name: string } }) {
  const router = useRouter();
  const { money } = useMoney();
  const { edit, read } = useAmount();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ amount: "", date: localToday(), note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const amount = read(f.amount);
    if (!amount) return setErr("Isi jumlahnya dulu.");
    if (!f.date || f.date > localToday()) return setErr("Isi tanggal hari ini atau sebelumnya.");
    setBusy(true); setErr("");
    const { error } = await createClient().from("goal_deposits").insert({ goal_id: goal.id, amount, date: f.date, note: f.note.trim() || null });
    setBusy(false);
    if (error) return setErr("Gagal mencatat setoran. Coba lagi.");
    setOpen(false);
    setF({ amount: "", date: localToday(), note: "" });
    toast(`${money(amount)} dicatat ke ${goal.name}`);
    router.refresh();
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Catat setoran ke ${goal.name}`} className="btn text-sm inline-flex items-center gap-1.5"><Plus size={15} /> Catat setoran</button>
      {open && (
        <Modal label={`Setoran ke ${goal.name}`} onClose={() => setOpen(false)}>
          <form onSubmit={save} className="space-y-4">
            <Head title={`Setoran ke ${goal.name}`} onClose={() => setOpen(false)} />
            <p className="text-sm text-muted">Untuk uang yang belum ada di transaksi. Kalau transfernya sudah tercatat, tandai transaksinya saja supaya tidak dobel.</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5"><span className="text-sm font-medium">Jumlah</span>
                <input data-autofocus name="deposit-amount" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: edit(e.target.value) })} placeholder="0" className="select tabular" /></label>
              <label className="block space-y-1.5"><span className="text-sm font-medium">Tanggal</span>
                <input name="deposit-date" type="date" value={f.date} max={localToday()} onChange={(e) => setF({ ...f, date: e.target.value })} className="select tabular !px-2" /></label>
            </div>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Catatan <span className="text-muted font-normal">(opsional)</span></span>
              <input value={f.note} maxLength={200} onChange={(e) => setF({ ...f, note: e.target.value })} className="select" /></label>
            {err && <p role="alert" className="text-sm text-bad">{err}</p>}
            <button disabled={busy} className="btn-primary w-full !py-2.5">{busy ? "Menyimpan..." : "Simpan setoran"}</button>
          </form>
        </Modal>
      )}
    </>
  );
}

/** Puts a transaction in a goal, moves it, or takes it out (""). It becomes Tabungan, so it isn't counted as spending. */
export async function tagGoal(t: { id: string; amount: number; date: string }, goalId: string, savingsId: string | undefined): Promise<boolean> {
  const db = createClient();
  if (!goalId) return !(await db.from("goal_deposits").delete().eq("transaction_id", t.id)).error;
  const { error } = await db.from("goal_deposits").upsert({ transaction_id: t.id, goal_id: goalId, amount: Math.abs(t.amount), date: t.date }, { onConflict: "transaction_id" });
  if (error) return false;
  if (!savingsId) return true;
  const { data, error: e2 } = await db.from("transactions").update({ category_id: savingsId, checked_at: new Date().toISOString() }).eq("id", t.id).select("id");
  return !e2 && !!data?.length;
}

export function DepositList({ deposits }: { deposits: GoalView["deposits"] }) {
  const router = useRouter();
  const { money, dayLabel } = useMoney();
  const [all, setAll] = useState(false);
  async function remove(id: string) {
    const { data, error } = await createClient().from("goal_deposits").delete().eq("id", id).select("id");
    if (error || !data?.length) return toast("Gagal menghapus. Coba lagi.");
    toast("Setoran dihapus dari target");
    router.refresh();
  }
  return (
    <details>
      <summary className="text-sm text-muted cursor-pointer">{deposits.length} setoran</summary>
      <ul className="mt-2 divide-y divide-line">
        {(all ? deposits : deposits.slice(0, 12)).map((d) => (
          <li key={d.id} className="flex items-center gap-3 py-1.5 text-sm">
            <span className="flex-1 min-w-0 truncate">{dayLabel(d.date)}<span className="text-muted">{d.note ? ` · ${d.note}` : d.transaction_id ? " · dari transaksi" : ""}</span></span>
            <span className="tabular">{money(d.amount)}</span>
            <button type="button" aria-label={`Hapus setoran ${money(d.amount)}`} onClick={() => remove(d.id)} className="p-1.5 rounded-full text-muted hover:text-bad"><X size={15} /></button>
          </li>
        ))}
      </ul>
      {!all && deposits.length > 12 && <button type="button" onClick={() => setAll(true)} className="text-sm underline underline-offset-2">Tampilkan semua</button>}
    </details>
  );
}

export function ArchiveButton({ id, name, archived }: { id: string; name: string; archived: boolean }) {
  const router = useRouter();
  return (
    <button type="button" className="btn text-sm" onClick={async () => {
      const { data, error } = await createClient().from("savings_goals").update({ archived_at: archived ? null : new Date().toISOString() }).eq("id", id).select("id");
      if (error || !data?.length) return toast("Gagal menyimpan. Coba lagi.");
      toast(archived ? `${name} dikembalikan` : `${name} diarsipkan`);
      router.refresh();
    }}>{archived ? "Kembalikan" : "Arsipkan"}</button>
  );
}

/** Savings transactions that aren't in a goal yet, each with a goal to put it in. */
export function Untagged({ txns, goals }: { txns: { id: string; name: string; amount: number; date: string }[]; goals: { id: string; name: string }[] }) {
  const router = useRouter();
  const { money, dayLabel } = useMoney();
  const [busy, setBusy] = useState("");
  async function put(list: typeof txns, goalId: string) {
    setBusy(list.length > 1 ? "all" : list[0].id);
    const ok = await Promise.all(list.map((t) => tagGoal(t, goalId, undefined)));
    setBusy("");
    toast(ok.every(Boolean) ? `Masuk ke ${goals.find((g) => g.id === goalId)?.name}` : "Sebagian gagal disimpan. Coba lagi.");
    router.refresh();
  }
  const options = goals.map((g) => ({ value: g.id, label: g.name }));
  return (
    <section className="card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><div className="font-medium">Tabungan yang belum masuk target</div><p className="text-sm text-muted">Transaksi berkategori Tabungan.</p></div>
        {txns.length > 1 && <div className="w-52"><Dropdown label="Masukkan semua ke" value="" placeholder={busy === "all" ? "Menyimpan..." : "Masukkan semua ke"} options={options} onChange={(g) => put(txns, g)} /></div>}
      </div>
      <ul className="divide-y divide-line">
        {txns.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
            <span className="flex-1 min-w-0"><span className="block truncate">{t.name}</span><span className="block text-xs text-muted">{dayLabel(t.date)}</span></span>
            <span className="tabular">{money(t.amount)}</span>
            <div className="w-44"><Dropdown label={`Target untuk ${t.name}`} value="" placeholder={busy === t.id ? "Menyimpan..." : "Pilih target"} options={options} onChange={(g) => put([t], g)} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}
