"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dropdown } from "@/components/Dropdown";
import { useMoney } from "@/components/Money";
import { toast } from "@/components/Toast";
import { SPLIT, splitPay, type Split } from "@/lib/goals";
import type { Alloc } from "@/lib/goals-data";
import { createClient } from "@/utils/supabase/client";

type Pay = { id: string; name: string; amount: number; date: string };

// How to divide a payday. A suggestion to follow yourself: it moves nothing and records nothing.
// pay: the pay just recorded. Without one (the Target page) it works on the usual income.
export function PaySplit({ alloc, goals, pay, usual, closable = false }: { alloc: Alloc; goals: { id: string; name: string }[]; pay: Pay | null; usual: number | null; closable?: boolean }) {
  const router = useRouter();
  const { money, dayLabel, unit } = useMoney();
  const saved = Object.fromEntries(SPLIT.map((s) => [s.key, alloc[s.key]])) as Split;
  const [edit, setEdit] = useState(false);
  const [p, setP] = useState<Split>(saved);
  const [goal, setGoal] = useState(alloc.goal_id ?? "");
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const amount = pay?.amount ?? Math.round((usual ?? 0) / unit) * unit;
  const sum = SPLIT.reduce((s, x) => s + p[x.key], 0);
  const rows = splitPay(amount, edit ? p : saved, unit);
  const goalName = goals.find((g) => g.id === (edit ? goal : alloc.goal_id))?.name;
  if (gone) return null;

  async function write(patch: Partial<Alloc>) {
    setBusy(true);
    const db = createClient();
    const { data } = await db.auth.getUser();
    const { data: rows, error } = await db.from("pay_allocations").update(patch).eq("user_id", data.user?.id ?? "").select("user_id");
    setBusy(false);
    if (error || !rows?.length) return toast("Gagal menyimpan. Coba lagi."), false;
    router.refresh();
    return true;
  }
  return (
    <section className="card p-5 space-y-4" data-testid="pay-split">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="font-medium">{pay ? `Gaji ${money(pay.amount)} sudah masuk` : "Pembagian gaji"}</p>
          <p className="text-sm text-muted">{pay ? `${pay.name}, ${dayLabel(pay.date)}. ` : amount ? `Dari pemasukan biasanya, ${money(amount)}. ` : "Catat gaji pertamamu untuk melihat jumlahnya. "}Ini saran saja, tidak ada uang yang dipindahkan.</p>
        </div>
        {closable && pay && <button type="button" aria-label="Tutup pembagian gaji" disabled={busy} onClick={async () => { if (await write({ hidden_txn: pay.id })) setGone(true); }} className="p-2 -mr-2 -mt-1 rounded-full text-muted hover:text-ink hover:bg-[var(--hover)]"><X size={17} /></button>}
      </div>
      <ul className="space-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-3">
            <span className="flex-1 min-w-0">{r.label}{r.key === "savings" && goalName && !edit && <span className="text-muted"> ke <Link href="/goals" className="underline underline-offset-2">{goalName}</Link></span>}</span>
            {edit
              ? <span className="inline-flex items-center gap-1"><input aria-label={`Persen ${r.label}`} name={`pct-${r.key}`} type="number" min={0} max={100} value={p[r.key]} onChange={(e) => setP({ ...p, [r.key]: Math.max(0, Math.min(100, Math.round(Number(e.target.value)) || 0)) })} className="select !w-20 !py-1.5 tabular text-right" />%</span>
              : <span className="tabular text-muted w-10 text-right">{r.percent}%</span>}
            {!!amount && <span className="tabular w-28 text-right font-medium">{money(r.amount)}</span>}
          </li>
        ))}
      </ul>
      {edit ? (
        <div className="space-y-3 border-t border-line pt-4">
          {!!goals.length && <div className="space-y-1.5"><span className="block text-sm font-medium">Tabungan untuk target</span>
            <Dropdown label="Tabungan untuk target" value={goal} onChange={setGoal} placeholder="Tanpa target" options={[{ value: "", label: "Tanpa target" }, ...goals.map((g) => ({ value: g.id, label: g.name }))]} /></div>}
          {sum !== 100 && <p role="alert" className="text-sm text-bad">Jumlahnya {sum}%. Harus pas 100%.</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy || sum !== 100} onClick={async () => { if (await write({ ...p, goal_id: goal || null })) { setEdit(false); toast("Pembagian gaji disimpan"); } }} className="btn-primary">Simpan</button>
            <button type="button" onClick={() => { setP(saved); setGoal(alloc.goal_id ?? ""); setEdit(false); }} className="btn">Batal</button>
          </div>
        </div>
      ) : <button type="button" onClick={() => { setP(saved); setEdit(true); }} className="btn text-sm">Ubah persentase</button>}
    </section>
  );
}
