// "kopi 25rb" as a transaction: amount, name, date and a category guess. No AI: plain rules, shown before saving.
// Pure, no "@/" imports: `node src/lib/quick.test.ts` runs it.

export type Quick = { name: string; amount: number; out: boolean; date: string; key: string | null }; // key: a built-in category key

const WORDS: [key: string, words: string][] = [
  ["INCOME", "gaji gajian bonus thr cashback refund honor komisi dapat terima"],
  ["SAVINGS", "nabung menabung tabungan"],
  ["FAMILY_SUPPORT", "ortu orangtua mama ibu bapak ayah papa mamah"],
  ["SUBSCRIPTIONS", "netflix spotify youtube icloud disney vidio viu langganan chatgpt claude canva"],
  ["RENT_AND_UTILITIES", "kos kosan kontrakan listrik pln pdam air wifi internet indihome pulsa kuota laundry galon"],
  ["TRANSPORTATION", "bensin pertalite pertamax gojek goride gocar grab grabbike grabcar maxim ojek ojol parkir tol krl mrt lrt transjakarta busway kereta bus angkot taksi bengkel"],
  ["MEDICAL", "obat apotek dokter klinik vitamin rs periksa"],
  ["ENTERTAINMENT", "bioskop nonton film game steam konser karaoke billiard futsal"],
  ["FOOD_AND_DRINK", "kopi makan minum sarapan jajan nasi ayam bakso mie mi sate soto warteg warung gofood grabfood shopeefood teh es roti snack cemilan martabak gorengan indomie seblak boba resto cafe kafe padang geprek"],
  ["GENERAL_MERCHANDISE", "belanja shopee tokopedia lazada tiktokshop baju celana sepatu tas indomaret alfamart alfamidi supermarket sabun shampo skincare"],
];
const back = (today: string, n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);

// "25.000" and "1.234.567" group thousands; "1,5" and "1.5" are decimals.
function number(raw: string, scaled: boolean, whole: boolean) {
  const s = raw.replace(/[.,]+$/, "");
  const m = s.match(/^([\d.,]*?)[.,](\d{1,2})$/);
  if (m && (scaled || !whole)) return Number(`${m[1].replace(/[.,]/g, "")}.${m[2]}`);
  if (m && /[.,]/.test(m[1])) return Number(m[1].replace(/[.,]/g, "")); // "25.000,00": the sen are dropped
  return Number(s.replace(/[.,]/g, ""));
}

/** rupiah: a bare number below 1000 means thousands ("kopi 25"). Null until there is an amount. */
export function parseQuick(input: string, today: string, rupiah = true): Quick | null {
  let text = ` ${input.replace(/\s+/g, " ").trim()} `, date = today;
  const take = (re: RegExp, f: (m: RegExpMatchArray) => void) => {
    const m = text.match(re);
    if (m) { f(m); text = text.replace(m[0], " "); }
    return !!m;
  };
  if (!take(/ (\d{1,2}) hari (?:yang )?lalu(?= )/i, (m) => (date = back(today, Number(m[1])))) && !take(/ kemarin lusa(?= )/i, () => (date = back(today, 2))))
    take(/ (?:kemarin|kemaren|semalam)(?: (?:pagi|siang|sore|malam))?(?= )/i, () => (date = back(today, 1)));
  take(/ (?:tadi(?: (?:pagi|siang|sore|malam))?|barusan|hari ini)(?= )/i, () => {});

  let amount = 0, plus = false;
  const cut = (at: number, len: number) => { text = `${text.slice(0, at)} ${text.slice(at + len)}`; };
  const both = text.match(/ (?:rp\.? ?)?(\d+) ?(?:jt|juta) ?(\d{1,3}) ?(?:rb|ribu|k)(?= )/i); // "1 juta 500 ribu"
  if (both) {
    amount = Number(both[1]) * 1e6 + Number(both[2]) * 1e3;
    cut(both.index!, both[0].length);
  } else {
    // The clearest amount wins: one with a unit, Rp or thousands dots, then the biggest bare number ("telur 2 kg 30rb").
    const found = [...text.matchAll(/ (\+?)(rp\.? ?)?(\d[\d.,]*) ?(rb|ribu|k|jt|juta)?(?= )/gi)].map((m) => {
      const unit = m[4]?.toLowerCase(), size = !unit ? 1 : /^j/.test(unit) ? 1e6 : 1e3;
      const clear = !!(m[2] || unit || /[.,]\d{3}/.test(m[3]));
      let n = number(m[3], !!unit, rupiah) * size;
      if (rupiah && !clear && n < 1000) n *= 1000;
      return { n, clear, plus: !!m[1], at: m.index!, len: m[0].length };
    });
    const best = found.sort((a, b) => Number(b.clear) - Number(a.clear) || b.n - a.n)[0];
    if (!best) return null;
    ({ n: amount, plus } = best);
    cut(best.at, best.len);
  }
  amount = rupiah ? Math.round(amount) : Math.round(amount * 100) / 100;
  if (!(amount > 0) || amount >= 1e11) return null;

  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const key = WORDS.find(([, list]) => list.split(" ").some((w) => words.includes(w)))?.[0] ?? (/ orang tua /i.test(text) ? "FAMILY_SUPPORT" : null);
  const name = text.replace(/ (?:beli|masuk)(?= )/gi, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const income = plus || key === "INCOME" || words.includes("masuk");
  return { name: name && name[0].toUpperCase() + name.slice(1), amount, out: !income, date, key: income ? "INCOME" : key };
}
