// What a daily notification says. Pure, no "@/" imports: `node src/lib/push-message.test.ts` runs it.
import { tone } from "./budget.ts";

export type PushFacts = { bills: { id: string; name: string; amount: number; date: string }[]; budgets: { id: string; label: string; budget: number; spent: number }[] };
export type Push = { title: string; body: string; url: string; keys: string[] };

/** One notification a day at most. sent: keys already told, so a bill or a budget level is never repeated. */
export function pushMessage(f: PushFacts, sent: Set<string>, today: string, money: (n: number) => string): Push | null {
  const items: { key: string; url: string; title: string; body: string }[] = [];
  for (const b of f.bills) items.push({ key: `bill:${b.id}:${b.date}`, url: "/recurring", title: `${b.name} ditagih ${b.date === today ? "hari ini" : "besok"}`, body: money(b.amount) });
  for (const b of f.budgets) {
    const t = tone(b.spent, b.budget);
    if (t === "ok" || !(b.budget > 0)) continue;
    items.push({
      key: `budget:${b.id}:${today.slice(0, 7)}:${t}`, url: "/budgets",
      title: t === "over" ? `Budget ${b.label} terlewati` : `Budget ${b.label} hampir habis`,
      body: t === "over" ? `Lebih ${money(b.spent - b.budget)} bulan ini` : `Sisa ${money(Math.max(0, b.budget - b.spent))} bulan ini`,
    });
  }
  const fresh = items.filter((i) => !sent.has(i.key));
  if (!fresh.length) return null;
  const keys = fresh.map((i) => i.key);
  if (fresh.length === 1) return { title: fresh[0].title, body: fresh[0].body, url: fresh[0].url, keys };
  const lines = fresh.slice(0, 4).map((i) => `${i.title}: ${i.body}`);
  if (fresh.length > 4) lines.push(`dan ${fresh.length - 4} lagi`);
  return { title: `${fresh.length} hal perlu dilihat`, body: lines.join("\n"), url: new Set(fresh.map((i) => i.url)).size === 1 ? fresh[0].url : "/", keys };
}

// Where browsers really receive notifications. The server posts to the address a browser sends, so anything else is refused.
const HOSTS = [/^web\.push\.apple\.com$/, /\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
export function pushHostOk(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}
