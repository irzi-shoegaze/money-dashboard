import { receiptForHelper } from "@/lib/llm/gate";
import { helperUser, nextJob, type HelperCli } from "@/lib/llm/helper";

// The helper's heartbeat: says which AI apps it has and picks up the next question.
export async function POST(request: Request) {
  const userId = await helperUser(request);
  if (!userId) return new Response("Forbidden", { status: 403 });
  const { clis } = (await request.json().catch(() => ({}))) as { clis?: HelperCli[] };
  const list = Array.isArray(clis) ? clis : [];
  // A question someone is waiting on goes before photos in line.
  const job = (await nextJob(userId, list)) ?? (list.some((c) => c?.id === "claude" && c.photos) ? await receiptForHelper(userId) : null);
  return Response.json({ job });
}
