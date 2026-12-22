"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMoney } from "@/components/Money";
import { emptyRule, saveRule } from "@/components/RuleForm";
import type { PayGuess } from "@/lib/pay";
import { createClient, updateMeta } from "@/utils/supabase/client";

const EVERY = { week: "minggu", "2 weeks": "2 minggu", month: "bulan" } as const;

// "Is this your pay?": regular money coming in that the bank filed as something else. Yes saves a rule that files it
// (and every past one) as Income, so the plan, budgets and leftover money count it. No never asks about that name again.
export function PayFound({ pay, filedAs, incomeId, notPay }: { pay: PayGuess; filedAs: string; incomeId: string; notPay: string[] }) {
  const router = useRouter();
  const { money0 } = useMoney();
  const [state, setState] = useState<"idle" | "busy" | "gone">("idle");
  const [err, setErr] = useState("");
  if (state === "gone") return null;
  async function yes() {
    setState("busy");
    const r = await saveRule(emptyRule({ match: pay.name, direction: "in", category_id: incomeId }), true);
    if (r.error) return setErr(r.error), setState("idle");
    setState("gone");
    router.refresh();
  }
  async function no() {
    setState("busy");
    const sb = createClient();
    await updateMeta(sb, { data: { not_pay: [...notPay, pay.name] } });
    setState("gone");
  }
  return (
    <section className="card p-5 space-y-3">
      <div className="space-y-1">
        <p className="font-medium">Apakah {money0(pay.typical)} tiap {EVERY[pay.every]} dari {pay.name} itu gajimu?</p>
        <p className="text-sm text-muted">Sekarang tercatat sebagai {filedAs}, jadi belum dihitung sebagai pemasukan.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={state === "busy"} onClick={yes}>Ya, itu gajiku</button>
        <button className="btn" disabled={state === "busy"} onClick={no}>Bukan</button>
      </div>
      {err && <p className="text-sm text-bad">{err}</p>}
    </section>
  );
}
