import { addAnswer, helperUser } from "@/lib/llm/helper";
import { finishReceipt } from "@/lib/receipt-queue";

export async function POST(request: Request) {
  const userId = await helperUser(request);
  if (!userId) return new Response("Forbidden", { status: 403 });
  const { id, text, status, kind } = (await request.json().catch(() => ({}))) as { id?: string; text?: string; status?: "done" | "failed"; kind?: string };
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return new Response("Bad request", { status: 400 });
  if (kind === "receipt") {
    const kept = await finishReceipt(userId, id, typeof text === "string" ? text.slice(0, 50_000) : "", status === "done");
    return new Response(null, { status: kept ? 204 : 410 });
  }
  const live = await addAnswer(userId, id, typeof text === "string" ? text : "", status === "done" || status === "failed" ? status : undefined);
  return new Response(null, { status: live ? 204 : 410 });
}
