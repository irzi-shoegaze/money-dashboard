// Transactions as CSV. Pure, no "@/" imports: `node src/lib/export.test.ts` runs it.
export type ExportRow = {
  date: string; amount: number; my_amount: number | null; currency: string | null; name: string; note: string | null; tags: string[] | null; ignored: boolean;
  category: { label: string } | null; account: { name: string; custom_name: string | null } | null;
};
const HEAD = ["Tanggal", "Nama", "Keluar", "Masuk", "Mata uang", "Kategori", "Akun", "Tag", "Catatan", "Bagianmu", "Disembunyikan"];

// A text cell starting with one of these runs as a formula in Excel and Sheets; the apostrophe keeps it text.
const text = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const cell = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function toCsv(rows: ExportRow[], home: string) {
  const lines = rows.map((r) => [
    r.date, text(r.name), r.amount > 0 ? String(r.amount) : "", r.amount < 0 ? String(-r.amount) : "", r.currency ?? home,
    text(r.category?.label ?? ""), text(r.account ? r.account.custom_name || r.account.name : ""), text((r.tags ?? []).join("; ")), text(r.note ?? ""),
    r.my_amount == null ? "" : String(r.my_amount), r.ignored ? "ya" : "",
  ]);
  // The first character tells Excel the file is UTF-8.
  return `\uFEFF${[HEAD, ...lines].map((l) => l.map(cell).join(",")).join("\r\n")}\r\n`;
}
