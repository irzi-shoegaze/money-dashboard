"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { useMoney } from "@/components/Money";
import { toast } from "@/components/Toast";

type State = "confirmed" | "not_subscription" | "stopped";
const patch = async (id: string, body: object) => {
  const res = await fetch(`/api/recurring/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return res?.ok ? null : ((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Gagal menyimpan. Coba lagi.";
};

/** Puts a subscription back, or marks a bill as one. */
export function StateButton({ id, state, label, done }: { id: string; state: State; label: string; done: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy} className="btn text-xs" onClick={async () => {
      setBusy(true);
      const err = await patch(id, { state });
      setBusy(false);
      toast(err ?? done);
      if (!err) router.refresh();
    }}>{label}</button>
  );
}

// Name, who it is shared with and the two corrections: not a subscription, or no longer paying.
export function SubscriptionEdit({ id, name, bankName, full, sharedBy, myShare }: { id: string; name: string; bankName: string; full: number; sharedBy: number; myShare: number | null }) {
  const router = useRouter();
  const { money, typed, parseAmount, currency } = useMoney();
  const show = (n: number) => (currency === "IDR" ? typed(String(Math.round(n))) : String(n));
  const read = (s: string) => Math.abs(currency === "IDR" ? Number(s.replace(/\D/g, "")) : parseAmount(s)) || 0;
  const edit = (s: string) => (currency === "IDR" ? typed(s) : s);
  const start = { name, full: show(full), people: String(sharedBy), mine: myShare == null ? "" : show(myShare) };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const people = Math.max(1, Math.min(50, Math.round(Number(f.people)) || 1)), price = read(f.full);
  const mine = f.mine ? read(f.mine) : price / people;

  async function send(body: object, done: string) {
    setBusy(true); setErr("");
    const e = await patch(id, body);
    setBusy(false);
    if (e) return setErr(e);
    setOpen(false);
    toast(done);
    router.refresh();
  }
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!price) return setErr("Isi harga penuhnya dulu.");
    if (mine > price) return setErr("Bagianmu tidak bisa lebih besar dari harga penuh.");
    send({ custom_name: f.name.trim() === bankName ? null : f.name.trim() || null, full_price: price, shared_by: people, my_share: f.mine ? mine : null }, `${f.name.trim() || bankName} disimpan`);
  }
  return (
    <>
      <button type="button" className="btn text-xs" aria-label={`Atur ${name}`} onClick={() => { setF(start); setErr(""); setOpen(true); }}>Atur</button>
      {open && (
        <Modal label={`Atur ${name}`} onClose={() => setOpen(false)}>
          <form onSubmit={save} className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="card-title">Atur langganan</div>
              <button type="button" aria-label="Tutup" onClick={() => setOpen(false)} className="p-2 -mr-2 rounded-full hover:bg-[var(--hover)]"><X size={18} /></button>
            </div>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Nama</span>
              <input name="name" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} className="select" />
              {name !== bankName && <span className="block text-xs text-muted">Di transaksi: {bankName}</span>}</label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5"><span className="text-sm font-medium">Harga penuh</span>
                <input name="full" inputMode="decimal" value={f.full} onChange={(e) => setF({ ...f, full: edit(e.target.value) })} className="select tabular" /></label>
              <label className="block space-y-1.5"><span className="text-sm font-medium">Dibagi berapa orang</span>
                <input name="people" type="number" min={1} max={50} value={f.people} onChange={(e) => setF({ ...f, people: e.target.value })} className="select tabular" /></label>
            </div>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Bagianku <span className="text-muted font-normal">(kosongkan untuk bagi rata)</span></span>
              <input name="mine" inputMode="decimal" value={f.mine} placeholder={price ? show(price / people) : "0"} onChange={(e) => setF({ ...f, mine: edit(e.target.value) })} className="select tabular" /></label>
            {(people > 1 || !!f.mine) && <p className="text-sm text-muted">Yang dihitung sebagai pengeluaranmu {money(mine)} tiap tagihan. Kalau teman mengganti uangmu, beri kategori Transfer masuk supaya tidak terhitung sebagai pemasukan.</p>}
            {err && <p role="alert" className="text-sm text-bad">{err}</p>}
            <button disabled={busy} className="btn-primary w-full !py-2.5">{busy ? "Menyimpan..." : "Simpan"}</button>
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <button type="button" disabled={busy} className="btn text-sm" onClick={() => send({ state: "stopped" }, `${name} ditandai sudah berhenti`)}>Sudah berhenti</button>
              <button type="button" disabled={busy} className="btn text-sm" onClick={() => send({ state: "not_subscription" }, `${name} dikeluarkan dari daftar`)}>Bukan langganan</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
