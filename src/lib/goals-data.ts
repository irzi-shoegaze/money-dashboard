import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allRows } from "@/lib/data";
import { progress, type Progress, type Split } from "@/lib/goals";

export type Goal = { id: string; name: string; target: number; starting: number; target_date: string | null; icon: string; color: string; note: string | null; archived_at: string | null };
export type GoalDeposit = { id: string; goal_id: string; transaction_id: string | null; amount: number; date: string; note: string | null };
export type Alloc = Split & { goal_id: string | null; hidden_txn: string | null };

// Goals, their deposits and the pay split. The first time, start_goals() (migration 0035) makes the split and the example goal.
export async function loadGoals(supabase: SupabaseClient, userId: string, today: string) {
  const alloc = () => supabase.from("pay_allocations").select("needs, family, subscriptions, savings, fun, goal_id, hidden_txn").eq("user_id", userId).maybeSingle();
  let { data: split } = await alloc();
  if (!split) {
    const { error } = await supabase.rpc("start_goals");
    if (error) throw new Error(error.message);
    split = (await alloc()).data;
  }
  const [{ data: goals, error }, deposits] = await Promise.all([
    supabase.from("savings_goals").select("id, name, target, starting, target_date, icon, color, note, archived_at").eq("user_id", userId).order("created_at"),
    allRows<GoalDeposit>((a, b) => supabase.from("goal_deposits").select("id, goal_id, transaction_id, amount, date, note").eq("user_id", userId).order("date", { ascending: false }).order("id").range(a, b)),
  ]);
  if (error) throw new Error(error.message);
  const list = ((goals ?? []) as Goal[]).map((g) => {
    const own = deposits.filter((d) => d.goal_id === g.id).map((d) => ({ ...d, amount: Number(d.amount) }));
    const goal = { ...g, target: Number(g.target), starting: Number(g.starting) };
    return { ...goal, deposits: own, progress: progress(goal, own, today) as Progress };
  });
  return { goals: list, alloc: split as Alloc | null };
}
export type GoalView = Awaited<ReturnType<typeof loadGoals>>["goals"][number];
