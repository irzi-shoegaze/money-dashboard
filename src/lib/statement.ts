// Bank statement import: CSV, OFX and QIF to transactions. Pure, no "@/" imports, so statement.test.ts runs with plain node.
// Output uses the app's sign: positive = money out.

export type Row = { date: string; amount: number; name: string; key: string; category?: string };
export type Table = { header: string[]; rows: string[][] };
export type DateOrder = "dmy" | "mdy" | "ymd";
// Column indexes; -1 = not used. A single signed amount, separate debit (out) and credit (in) columns, or one amount with
// a column that says which it is (sign: D/K, DB/CR, Debit/Kredit).
export type Mapping = { date: number; name: number; amount: number; debit: number; credit: number; order: DateOrder; outPositive: boolean; category?: number; sign?: number };
export type Parsed = { kind: "csv"; table: Table; mapping: Mapping } | { kind: "ofx" | "qif"; rows: Row[] };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// Also the Indonesian names that differ: Mei, Agustus (Agu, Agt, Ags), Oktober, Desember.
const LOCAL: Record<string, number> = { mei: 5, agu: 8, agt: 8, ags: 8, okt: 10, des: 12 };
const monthNo = (s: string) => LOCAL[s.toLowerCase()] ?? MONTHS.indexOf(s.toLowerCase()) + 1;
const pad = (n: number) => String(n).padStart(2, "0");

// "1/10/2026", "2026/10/01", "01-10-26", "1 Oct 2026", "Oct 1, 2026", "20261001", "2026-10-01 09:30", "1/10'26" (QIF).
export function parseDate(raw: string, order: DateOrder): string | null {
  const s = raw.trim().replace(/'/g, "/").replace(/[T\s]\d{1,2}:\d{2}.*$/, "").replace(/(\d{4})\s+\d{1,2}\.\d{2}(\.\d{2})?(\s*WI[BT]A?)?$/i, "$1");
  let y: number, m: number, d: number;
  let p: RegExpMatchArray | null;
  if ((p = s.match(/^(\d{4})(\d{2})(\d{2})/))) [y, m, d] = [+p[1], +p[2], +p[3]];
  else if ((p = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) [y, m, d] = [+p[1], +p[2], +p[3]];
  else if ((p = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/))) {
    [d, m] = order === "mdy" ? [+p[2], +p[1]] : [+p[1], +p[2]];
    y = +p[3];
  } else if ((p = s.match(/^(\d{1,2})[-\s/]([a-z]{3})[a-z]*[-\s/,]+(\d{2}|\d{4})$/i))) [d, m, y] = [+p[1], monthNo(p[2]), +p[3]];
  else if ((p = s.match(/^([a-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})$/i))) [m, d, y] = [monthNo(p[1]), +p[2], +p[3]];
  else return null;
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  return new Date(iso + "T00:00:00Z").getUTCDate() === d ? iso : null; // rejects 31 Feb
}

const NUMERIC_DATE = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/;
// Which way round dd/mm and mm/dd go: the data decides when a day is over 12, else the country's own date format.
export function dateOrder(values: string[], locale: string): DateOrder {
  if (values.some((v) => /^\s*\d{4}[-/.]?\d{2}/.test(v))) return "ymd";
  let dmy = false, mdy = false;
  for (const v of values) {
    const p = v.trim().match(NUMERIC_DATE);
    if (!p) continue;
    if (+p[1] > 12) dmy = true;
    if (+p[2] > 12) mdy = true;
  }
  if (dmy !== mdy) return dmy ? "dmy" : "mdy";
  const parts = new Intl.DateTimeFormat(locale).formatToParts(new Date(Date.UTC(2020, 11, 31)));
  const i = (t: string) => parts.findIndex((x) => x.type === t);
  return i("month") < i("day") ? "mdy" : "dmy";
}

// "1,234.56", "1.234,56", "1,25,000.00", "-$45.20", "(12.00)", "12.00 DR", "£3.50". Empty or "-" = null.
export function parseAmount(raw: string, locale = "en-US"): number | null {
  let s = raw.trim().replace(/\bRp\.?\s*/i, "");
  if (!s || s === "-") return null;
  let neg = /^\(.*\)$/.test(s) || /-/.test(s.replace(/\d[-]\d/g, "")) || /\b(DR|DB)\.?$/i.test(s);
  s = s.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  const last = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  const sep = s[last];
  // Rupiah has no thousandths, so in Indonesia "150.000" and "150,000" are both a hundred and fifty thousand.
  // Both marks: the last is the decimal. One mark used once: decimal unless 3 digits follow, then the country decides.
  const isDecimal = last >= 0 && (
    (s.includes(".") && s.includes(","))
    || (s.split(sep).length === 2 && (s.length - last - 1 !== 3 || (!/^id\b/i.test(locale) && sep === new Intl.NumberFormat(locale).format(1.5)[1])))
  );
  const n = isDecimal ? Number(s.slice(0, last).replace(/[.,]/g, "") + "." + s.slice(last + 1)) : Number(s.replace(/[.,]/g, ""));
  if (!Number.isFinite(n)) return null;
  if (/^-?0+(\.0+)?$/.test(String(n))) neg = false;
  return neg ? -n : n;
}

// RFC 4180-ish: quoted fields, "" escapes, newlines inside quotes.
function splitRows(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += c;
        i++;
      }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(cell);
      cell = "";
    }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

const looksDate = (v: string) => parseDate(v, "dmy") !== null || parseDate(v, "mdy") !== null;

// Delimiter: the one giving the most rows with the same (2+) field count. Header: the row just above the first
// row with a date in it, when it has no dates itself (skips bank preambles like ASB's account lines).
export function readTable(text: string): Table {
  const clean = text.replace(/^﻿/, "");
  let best: string[][] = [];
  let bestScore = -1;
  for (const d of [",", ";", "\t", "|"]) {
    const rows = splitRows(clean, d);
    const counts = new Map<number, number>();
    for (const r of rows) if (r.length > 1) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
    const score = Math.max(0, ...counts.values());
    if (score > bestScore) {
      bestScore = score;
      best = rows;
    }
  }
  const first = best.findIndex((r) => r.length > 1 && r.some(looksDate));
  if (first < 0) return { header: [], rows: [] };
  const width = best[first].length;
  const h = best[first - 1];
  const hasHeader = !!h && h.length >= width - 1 && !h.some(looksDate);
  const header = hasHeader ? Array.from({ length: width }, (_, i) => h[i] || `Column ${i + 1}`) : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
  return { header, rows: best.slice(first).filter((r) => r.length >= Math.min(width, 2)) };
}

const find = (header: string[], tests: RegExp[], skip: RegExp = /$^/) => {
  for (const t of tests) {
    const i = header.findIndex((h) => t.test(h) && !skip.test(h));
    if (i >= 0) return i;
  }
  return -1;
};

// A column that only says which way the money went.
const OUT = /^(d|db|dr|debit|debet|keluar)\.?$/i, IN = /^(k|c|cr|kredit|credit|masuk)\.?$/i;

export function guessMapping(t: Table, locale: string): Mapping {
  const h = t.header.map((x) => x.toLowerCase().trim());
  const col = (i: number) => t.rows.slice(0, 50).map((r) => r[i] ?? "");
  let date = find(h, [/^(transaction |txn |posted |posting )?date$/, /date/, /^(tanggal|tgl\.?)( transaksi)?$/, /tanggal|\btgl\b/], /value|process|created|valuta|efektif|cetak/);
  if (date < 0) date = h.findIndex((_, i) => col(i).filter(looksDate).length > col(i).length / 2);
  let name = find(h, [/payee/, /counter ?party/, /^name$/, /^details$/, /narration/, /description/, /merchant/, /memo/, /particulars/, /reference/, /keterangan|uraian|deskripsi|rincian|berita/]);
  if (name < 0) name = h.findIndex((_, i) => i !== date && col(i).some((v) => /[a-z]{3}/i.test(v) && parseAmount(v) === null));
  const amount = find(h, [/^amount$/, /^amount\b/, /amount/, /betrag|montant|importe|importo|bedrag|belopp|monto|valor/, /nominal|jumlah|mutasi|nilai/], /balance|saldo|foreign|local|credit|kredit|debit|debet|\bcr\b|\bdr\b/);
  const debit = amount >= 0 ? -1 : find(h, [/withdrawal/, /debit/, /money out/, /paid out/, /^d[rb]$/, /\bout\b/, /debet|keluar|penarikan/]);
  const credit = amount >= 0 ? -1 : find(h, [/deposit/, /credit/, /money in/, /paid in/, /^cr$/, /\bin\b/, /kredit|masuk|setoran/]);
  const category = find(h, [/^category$/, /categor/, /kategori/]);
  const sign = amount < 0 ? -1 : h.findIndex((_, i) => { const v = col(i).filter(Boolean); return i !== amount && v.length > 0 && v.every((x) => OUT.test(x) || IN.test(x)); });
  return { ...(sign >= 0 && { sign }), date, name, amount, debit, credit, order: dateOrder(date >= 0 ? col(date) : [], locale), outPositive: false, category };
}

const NO_NAME = "Transaksi impor";

// Stable dedupe keys: the same date, amount and name gets 1, 2, 3... in file order, so re-importing adds nothing.
export function withKeys(rows: Omit<Row, "key">[], ids?: (string | undefined)[]): Row[] {
  const seen = new Map<string, number>();
  return rows.map((r, i) => {
    const base = `${r.date}|${r.amount.toFixed(2)}|${r.name.toLowerCase()}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...r, key: ids?.[i] ? `id:${ids[i]}` : `${base}|${n}` };
  });
}

export function applyMapping(t: Table, m: Mapping, locale: string): { rows: Row[]; skipped: number } {
  const out: Omit<Row, "key">[] = [];
  let skipped = 0;
  for (const r of t.rows) {
    const date = m.date >= 0 ? parseDate(r[m.date] ?? "", m.order) : null;
    let amount: number | null = null;
    if (m.amount >= 0) {
      const a = parseAmount(r[m.amount] ?? "", locale);
      // Most banks export money out as negative; the app stores it as positive.
      if (a !== null) amount = m.outPositive ? a : -a;
      if (a !== null && (m.sign ?? -1) >= 0) {
        const v = r[m.sign!] ?? "";
        amount = OUT.test(v) ? Math.abs(a) : IN.test(v) ? -Math.abs(a) : null;
      }
    } else {
      const dr = m.debit >= 0 ? parseAmount(r[m.debit] ?? "", locale) : null;
      const cr = m.credit >= 0 ? parseAmount(r[m.credit] ?? "", locale) : null;
      if (dr !== null || cr !== null) amount = Math.abs(dr ?? 0) - Math.abs(cr ?? 0);
    }
    const name = (m.name >= 0 ? r[m.name] ?? "" : "").replace(/\s+/g, " ").trim();
    if (!date || amount === null || !amount) skipped++;
    else {
      const category = (m.category ?? -1) >= 0 ? (r[m.category!] ?? "").trim() : "";
      out.push({ date, amount: Math.round(amount * 100) / 100, name: name || NO_NAME, ...(category && { category }) });
    }
  }
  return { rows: withKeys(out), skipped };
}

// OFX 1.x (SGML, unclosed tags) and 2.x (XML). TRNAMT is negative for money out. FITID is the bank's own id.
function parseOfx(text: string): Row[] {
  const tag = (block: string, t: string) => block.match(new RegExp(`<${t}>([^<\\r\\n]*)`, "i"))?.[1].trim() ?? "";
  const rows: Omit<Row, "key">[] = [];
  const ids: string[] = [];
  for (const b of text.split(/<STMTTRN>/i).slice(1)) {
    const date = parseDate(tag(b, "DTPOSTED"), "ymd");
    const amt = parseAmount(tag(b, "TRNAMT"));
    if (!date || !amt) continue;
    rows.push({ date, amount: -amt, name: (tag(b, "NAME") || tag(b, "MEMO") || NO_NAME).replace(/&amp;/g, "&") });
    ids.push(tag(b, "FITID"));
  }
  return withKeys(rows, ids);
}

// QIF: one field per line (D date, T amount, P payee, M memo), records end with "^". Negative T = money out.
function parseQif(text: string, order: DateOrder, locale: string): Row[] {
  const rows: Omit<Row, "key">[] = [];
  for (const rec of text.split(/^\^\s*$/m)) {
    const f: Record<string, string> = {};
    for (const line of rec.split(/\r?\n/)) if (/^[A-Z]/.test(line) && !line.startsWith("!")) f[line[0]] ??= line.slice(1).trim();
    const date = f.D ? parseDate(f.D, order) : null;
    const amt = f.T ? parseAmount(f.T, locale) : null;
    if (date && amt) rows.push({ date, amount: -amt, name: f.P || f.M || NO_NAME });
  }
  return withKeys(rows);
}

export function parseStatement(text: string, filename: string, locale: string): Parsed {
  if (/<OFX>|OFXHEADER/i.test(text) || /\.(ofx|qfx)$/i.test(filename)) return { kind: "ofx", rows: parseOfx(text) };
  if (/^\s*!Type:/i.test(text) || /\.qif$/i.test(filename)) {
    const dates = [...text.matchAll(/^D(.+)$/gm)].map((m) => m[1].replace(/'/g, "/"));
    return { kind: "qif", rows: parseQif(text, dateOrder(dates, locale), locale) };
  }
  const table = readTable(text);
  return { kind: "csv", table, mapping: guessMapping(table, locale) };
}

// A bank's own category name (Chase, Amex, Monzo exports) to broke's category key. null = leave it unsorted.
const CATEGORY_WORDS: [RegExp, string][] = [
  [/gaji|upah|pemasukan|pendapatan/, "INCOME"],
  [/makan|minum|kuliner|jajan/, "FOOD_AND_DRINK"],
  [/langganan/, "SUBSCRIPTIONS"],
  [/tabungan|menabung/, "SAVINGS"],
  [/orang tua|keluarga/, "FAMILY_SUPPORT"],
  [/\bkos|sewa|listrik|pulsa|tagihan/, "RENT_AND_UTILITIES"],
  [/bensin|transportasi|parkir|ojek/, "TRANSPORTATION"],
  [/kesehatan|apotek|obat/, "MEDICAL"],
  [/hiburan/, "ENTERTAINMENT"],
  [/belanja/, "GENERAL_MERCHANDISE"],
  [/payroll|salary|paycheck|wage|income|deposit|refund/, "INCOME"],
  [/grocer|supermarket/, "GROCERIES"],
  [/restaurant|dining|food|drink|coffee|cafe|takeaway|eating/, "FOOD_AND_DRINK"],
  [/rent|mortgage|bill|utilit|electric|internet|phone|mobile|insurance/, "RENT_AND_UTILITIES"],
  [/gas|fuel|auto|transport|car|uber|taxi|parking|transit/, "TRANSPORTATION"],
  [/travel|flight|airline|hotel|holiday/, "TRAVEL"],
  [/entertain|subscription|stream|movie|music|game/, "ENTERTAINMENT"],
  [/health|medical|pharmac|doctor|dental|fitness|gym/, "MEDICAL"],
  [/personal|beauty|hair/, "PERSONAL_CARE"],
  [/shop|merchandise|retail|clothing/, "GENERAL_MERCHANDISE"],
  [/home|garden|hardware/, "HOME_IMPROVEMENT"],
  [/transfer|saving/, "TRANSFER_OUT"],
  [/fee|interest|charge/, "BANK_FEES"],
  [/tax|gift|donat|charit/, "GOVERNMENT_AND_NON_PROFIT"],
  [/loan/, "LOAN_PAYMENTS"],
  [/service/, "GENERAL_SERVICES"],
];
export function categoryKey(text: string | undefined, labels: Record<string, string> = {}): string | null {
  const t = (text ?? "").toLowerCase().trim();
  if (!t) return null;
  for (const [key, label] of Object.entries(labels)) if (label.toLowerCase() === t) return key;
  return CATEGORY_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
}

export type Saved = { date: string; amount: number; name: string; import_key: string | null; here: boolean }; // here: in the account this goes into
/**
 * What an import would add. have: rows already there with the same key (this file, or one that overlaps it, was imported
 * before). alike: same day and amount as something recorded another way: typed in, from a receipt, or from another kind of
 * file. Each saved row answers for one imported row, so two equal lunches with one receipt still leave one to add.
 */
export function compareSaved(rows: Row[], saved: Saved[]) {
  const keys = new Set(saved.filter((s) => s.here && s.import_key).map((s) => s.import_key));
  const mine = new Set(rows.map((r) => r.key));
  const have = new Set(rows.filter((r) => keys.has(r.key)).map((r) => r.key));
  const alike = new Map<string, string>(); // row key to the name it was saved under
  // The very same row in another account counts too: the file went into a new account by mistake.
  const pool = saved.filter((s) => !s.import_key || (s.here ? !mine.has(s.import_key) : mine.has(s.import_key)));
  for (const r of rows) {
    if (have.has(r.key)) continue;
    const i = pool.findIndex((s) => s.date === r.date && Math.abs(s.amount - r.amount) < 0.005);
    if (i >= 0) alike.set(r.key, pool.splice(i, 1)[0].name);
  }
  return { have, alike };
}
