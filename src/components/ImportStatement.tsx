"use client";

import { Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Dropdown } from "@/components/Dropdown";
import { useMoney } from "@/components/Money";
import { Modal } from "@/components/Modal";
import { toast } from "@/components/Toast";
import { applyRules, RULE_COLS, type Rule } from "@/lib/rules";
import { applyMapping, categoryKey, compareSaved, parseStatement, type DateOrder, type Mapping, type Parsed, type Row, type Saved } from "@/lib/statement";
import { pdfToTable, type PdfItem } from "@/lib/statement-pdf";
import { createClient } from "@/utils/supabase/client";

type Acct = { id: string; label: string };
const NEW = "__new";
const ORDERS: { value: DateOrder; label: string }[] = [
  { value: "dmy", label: "Hari dulu (31/12/2026)" },
  { value: "mdy", label: "Bulan dulu (12/31/2026)" },
  { value: "ymd", label: "Tahun dulu (2026/12/31)" },
];

// "Import a bank statement": CSV, OFX or QIF from any bank. Rows are manual, keyed so a second import of the
// same file adds nothing (transactions.import_key, migration 0016). Goes into a manual account or a new one.
// trigger: draw your own opener (the Add accounts card) instead of the button.
export function ImportStatement({ accounts, locale, currency, link = false, trigger }: { accounts: Acct[]; locale: string; currency: string; link?: boolean; trigger?: (open: () => void) => React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState("");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [m, setM] = useState<Mapping | null>(null);
  const [account, setAccount] = useState((accounts.find((a) => !/^(tunai|cash)$/i.test(a.label)))?.id ?? NEW);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null); // a locked PDF waiting for its password
  const [pdfPass, setPdfPass] = useState("");

  const result = useMemo((): { rows: Row[]; skipped: number } => {
    if (!parsed) return { rows: [], skipped: 0 };
    if (parsed.kind !== "csv") return { rows: parsed.rows, skipped: 0 };
    return m ? applyMapping(parsed.table, m, locale) : { rows: [], skipped: 0 };
  }, [parsed, m, locale]);
  const { money, dateLabel } = useMoney();
  const [saved, setSaved] = useState<Saved[] | null>(null); // what you already have in these dates; null while loading
  const [skipAlike, setSkipAlike] = useState(true);
  const days = result.rows.map((r) => r.date).sort(), from = days[0], to = days[days.length - 1];

  // What is already recorded in the file's dates, to say before importing how much is new.
  useEffect(() => {
    setSaved(null);
    if (!from) return;
    let live = true;
    (async () => {
      const db = createClient();
      const { data: { session } } = await db.auth.getSession();
      const all: Saved[] = [];
      for (let i = 0; session; i += 1000) {
        const { data, error } = await db.from("transactions").select("date, amount, name, import_key, account_id").eq("user_id", session.user.id).gte("date", from).lte("date", to).order("id").range(i, i + 999);
        if (error) return;
        all.push(...data.map((t) => ({ date: t.date as string, amount: Number(t.amount), name: t.name as string, import_key: t.import_key as string | null, here: t.account_id === account })));
        if (data.length < 1000) break;
      }
      if (live) setSaved(all);
    })();
    return () => { live = false; };
  }, [from, to, account]);
  const { have, alike } = useMemo(() => compareSaved(result.rows, saved ?? []), [result, saved]);
  const fresh = result.rows.filter((r) => !have.has(r.key) && !(skipAlike && alike.has(r.key)));

  function reset() {
    setOpen(false);
    setParsed(null);
    setM(null);
    setFile("");
    setErr("");
    setPdfFile(null);
    setPdfPass("");
  }

  // Read here in the browser: a PDF statement never leaves this device.
  async function readPdf(f: File, pass?: string) {
    setBusy(true);
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const doc = await pdfjs.getDocument({ data: await f.arrayBuffer(), password: pass }).promise;
      const items: PdfItem[] = [];
      for (let page = 1; page <= doc.numPages; page++) {
        for (const it of (await (await doc.getPage(page)).getTextContent()).items) {
          if ("str" in it && it.str.trim()) items.push({ str: it.str, x: it.transform[4], right: it.transform[4] + it.width, y: it.transform[5], page });
        }
      }
      const t = pdfToTable(items, locale);
      if (!t) return setErr(items.length ? "Tidak ada transaksi di PDF itu. Apakah ini mutasi rekening?" : "PDF itu hasil scan, jadi tidak ada teksnya. Unduh CSV atau PDF asli dari bankmu.");
      setPdfFile(null);
      setFile(f.name);
      setNewName(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 60) || "Rekening impor");
      setParsed({ kind: "csv", ...t });
      setM(t.mapping);
    } catch (e) {
      // Many banks lock statements with a password.
      if ((e as { name?: string }).name === "PasswordException") {
        setPdfFile(f);
        setErr(pass ? "Kata sandinya salah. Coba lagi." : "");
      } else {
        console.error("[broke] pdf statement:", e);
        setErr("PDF itu tidak bisa dibaca.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function choose(f: File | undefined) {
    if (!f) return;
    setErr("");
    const pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
    if (f.size > (pdf ? 25e6 : 5e6)) return setErr(`File itu lebih dari ${pdf ? 25 : 5} MB. Unduh rentang tanggal yang lebih pendek.`);
    if (pdf) return readPdf(f);
    const p = parseStatement(await f.text(), f.name, locale);
    if (p.kind === "csv" && !p.table.rows.length) return setErr("Tidak ada baris yang bertanggal. Apakah ini file mutasi dari bank?");
    setFile(f.name);
    setNewName(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 60) || "Rekening impor");
    setParsed(p);
    setM(p.kind === "csv" ? p.mapping : null);
  }

  async function submit() {
    if (!fresh.length) return setErr("Tidak ada yang perlu diimpor.");
    setBusy(true);
    setErr("");
    const supabase = createClient();
    let acct = account;
    if (acct === NEW) {
      // Currency left empty: a manual account is in the home currency (migration 0015).
      const { data, error } = await supabase.from("accounts").insert({ name: newName.trim() || "Rekening impor", type: "depository", subtype: "checking", current_balance: 0, manual: true }).select("id").single();
      if (error) return setBusy(false), setErr("Gagal membuat akun.");
      acct = data.id;
    }
    const [{ data: rules }, { data: cats }] = await Promise.all([
      supabase.from("rules").select(RULE_COLS).order("created_at", { ascending: false }),
      supabase.from("categories").select("id, key, label").is("user_id", null),
    ]);
    const catId = Object.fromEntries((cats ?? []).map((c) => [c.key, c.id]));
    const labels = Object.fromEntries((cats ?? []).map((c) => [c.key, c.label]));
    const rows = fresh.map((r) => {
      const p = applyRules((rules ?? []) as Rule[], { ...r, account_id: acct });
      return { account_id: acct, date: r.date, amount: r.amount, name: r.name, merchant_name: r.name, import_key: r.key, manual: true,
        category_id: p.category_id ?? catId[categoryKey(r.category, labels) ?? ""] ?? null, custom_name: p.custom_name ?? null, ignored: p.ignored ?? false, tags: p.tags ?? [] };
    });
    let added = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const { data, error } = await supabase.from("transactions").upsert(rows.slice(i, i + 500), { onConflict: "account_id,import_key", ignoreDuplicates: true }).select("id");
      if (error) {
        setBusy(false);
        return setErr(/import_key/.test(error.message) ? "Database perlu diperbarui dulu. Buka Setup." : `Gagal menyimpan transaksi${added ? ` setelah ${added}` : ""}.`);
      }
      added += data?.length ?? 0;
    }
    if (added) await fetch("/api/recurring/find", { method: "POST" }).catch(() => null); // repeating charges in what came in
    setBusy(false);
    const dupes = result.rows.length - added;
    toast(`${added} ditambahkan${dupes ? `, ${dupes} dilewati karena sudah ada` : ""}`);
    reset();
    router.refresh();
  }

  const cols = parsed?.kind === "csv" ? parsed.table.header.map((h, i) => ({ value: String(i), label: h.replace(/^Column (?=\d+$)/, "Kolom ") })) : [];
  const none = { value: "-1", label: "Tidak dipakai" };
  const pick = (label: string, key: "date" | "name" | "amount" | "debit" | "credit" | "sign", optional = false) =>
    m && (
      <div className="space-y-1.5">
        <span className="block text-sm font-medium">{label}</span>
        <Dropdown label={label} value={String(m[key] ?? -1)} onChange={(v) => setM({ ...m, [key]: Number(v) })} placeholder="Pilih kolom" options={optional ? [none, ...cols] : cols} />
      </div>
    );
  const split = !!m && m.amount < 0, marked = !split && (m?.sign ?? -1) >= 0;

  return (
    <>
      {trigger ? trigger(() => setOpen(true)) : <button onClick={() => setOpen(true)} className={link ? "hit inline-flex items-center gap-1 text-ink underline underline-offset-2 hover:opacity-70" : "btn inline-flex items-center gap-1.5"}>
        <Upload size={14} /> Impor mutasi rekening
      </button>}
      {open && (
        <Modal label="Impor mutasi rekening" onClose={reset} className="md:!max-w-2xl">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="card-title">Impor mutasi rekening</div>
              <button type="button" aria-label="Tutup" onClick={reset} className="p-2 -mr-2 rounded-full hover:bg-[var(--hover)]"><X size={18} /></button>
            </div>
            <p className="text-sm text-muted">Unduh mutasi atau e-statement dari bankmu, lalu pilih filenya di sini. Bisa CSV, PDF, OFX, atau QIF. PDF dibaca di perangkat ini saja. File yang sama, atau yang tanggalnya tumpang tindih, tidak akan tercatat dua kali kalau masuk ke akun yang sama.</p>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">File mutasi</span>
              <input data-autofocus type="file" accept=".csv,.txt,.ofx,.qfx,.qif,.pdf,text/csv,application/pdf" onChange={(e) => choose(e.target.files?.[0])} className="select file:mr-3 file:rounded-full file:border-0 file:bg-canvas file:px-3 file:py-1 file:text-sm" />
            </label>
            {pdfFile && (
              <form onSubmit={(e) => { e.preventDefault(); readPdf(pdfFile, pdfPass); }} className="space-y-2">
                <p className="text-sm">PDF ini terkunci. Bank biasanya memakai tanggal lahir atau nomor nasabah, dan emailnya menjelaskan yang mana. Kata sandinya tetap di perangkat ini.</p>
                <div className="flex gap-2">
                  <input type="password" autoComplete="off" value={pdfPass} onChange={(e) => setPdfPass(e.target.value)} aria-label="Kata sandi PDF" className="select flex-1" />
                  <button disabled={!pdfPass || busy} className="btn-primary shrink-0">{busy ? "Membuka..." : "Buka"}</button>
                </div>
              </form>
            )}

            {parsed && (
              <>
                <p className="text-sm text-muted">
                  {file}: {/\.pdf$/i.test(file) ? "PDF" : parsed.kind.toUpperCase()}, {result.rows.length} transaksi{result.skipped ? `, ${result.skipped} baris dilewati (tanpa tanggal atau jumlah)` : ""}.{saved && !!result.rows.length && <span data-testid="import-new" className="text-ink"> {result.rows.length - have.size} baru, {have.size} sudah ada.</span>}
                </p>

                {m && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {pick("Tanggal", "date")}
                    <div className="space-y-1.5">
                      <span className="block text-sm font-medium">Format tanggal</span>
                      <Dropdown label="Format tanggal" value={m.order} onChange={(v) => setM({ ...m, order: v as DateOrder })} placeholder="Pilih" options={ORDERS} />
                    </div>
                    {pick("Keterangan", "name")}
                    <div className="space-y-1.5">
                      <span className="block text-sm font-medium">Jumlah uang</span>
                      <Dropdown
                        label="Jumlah uang" placeholder="Pilih"
                        value={split ? "split" : marked ? "sign" : m.outPositive ? "pos" : "neg"}
                        onChange={(v) => setM(v === "split"
                          ? { ...m, sign: -1, amount: -1, debit: m.debit >= 0 ? m.debit : 0, credit: m.credit >= 0 ? m.credit : 0 }
                          : { ...m, amount: m.amount >= 0 ? m.amount : Math.max(0, m.debit), outPositive: v === "pos", sign: v === "sign" ? Math.max(0, m.sign ?? 0) : -1 })}
                        options={[
                          { value: "neg", label: "Satu kolom, uang keluar bertanda minus" },
                          { value: "pos", label: "Satu kolom, uang keluar tanpa minus" },
                          { value: "split", label: "Kolom debit dan kredit terpisah" },
                          { value: "sign", label: "Satu kolom, ditambah kolom D/K" },
                        ]}
                      />
                    </div>
                    {split ? <>{pick("Debit (uang keluar)", "debit", true)}{pick("Kredit (uang masuk)", "credit", true)}</> : pick("Jumlah", "amount")}
                    {marked && pick("Kolom D/K", "sign")}
                  </div>
                )}

                <div className="border border-line rounded-xl overflow-hidden">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-muted border-b border-line"><th className="px-3 py-2 font-medium">Tanggal</th><th className="px-3 py-2 font-medium">Keterangan</th><th className="px-3 py-2 font-medium text-right">Jumlah</th></tr></thead>
                    <tbody>
                      {result.rows.slice(0, 5).map((r) => (
                        <tr key={r.key} className="border-b border-line last:border-0">
                          <td className="px-3 py-2 tabular whitespace-nowrap">{dateLabel(r.date, { day: "numeric", month: "short", year: "numeric" })}</td>
                          <td className="px-3 py-2 truncate max-w-0 w-full">{r.name}</td>
                          <td className={`px-3 py-2 tabular text-right whitespace-nowrap ${r.amount < 0 ? "text-good" : ""}`}>{r.amount < 0 ? `+${money(-r.amount, currency)}` : money(r.amount, currency)}</td>
                        </tr>
                      ))}
                      {!result.rows.length && <tr><td colSpan={3} className="px-3 py-4 text-center text-muted">Tidak ada baris yang terbaca dengan kolom ini.</td></tr>}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <span className="block text-sm font-medium">Masuk ke akun</span>
                    <Dropdown label="Masuk ke akun" value={account} onChange={setAccount} placeholder="Pilih akun"
                      options={[...accounts.map((a) => ({ value: a.id, label: a.label })), { value: NEW, label: "Akun baru", hint: `Dalam ${currency}` }]} />
                  </div>
                  {account === NEW && (
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium">Nama akun</span>
                      <input value={newName} onChange={(e) => setNewName(e.target.value)} className="select" />
                    </label>
                  )}
                </div>
              </>
            )}

            {parsed && !!alike.size && (
              <div className="rounded-xl bg-amber-50 px-3 py-2 text-sm space-y-1">
                <label className="flex items-start gap-2"><input type="checkbox" checked={skipAlike} onChange={(e) => setSkipAlike(e.target.checked)} className="mt-1" />
                  <span>Lewati {alike.size} baris yang tanggal dan jumlahnya sama dengan transaksi yang sudah kamu catat, misalnya dari struk.</span></label>
                <details><summary className="cursor-pointer text-muted">Lihat</summary>
                  <ul className="mt-1 space-y-0.5">{result.rows.filter((r) => alike.has(r.key)).slice(0, 50).map((r) => <li key={r.key}>{dateLabel(r.date, { day: "numeric", month: "short" })}, {money(Math.abs(r.amount), currency)}: {r.name} = {alike.get(r.key)}</li>)}</ul>
                </details>
              </div>
            )}
            {err && <p role="alert" className="text-sm text-bad">{err}</p>}
            {parsed && <button onClick={submit} disabled={busy || !saved || !fresh.length} className="btn-primary w-full !py-2.5">{busy ? "Mengimpor..." : fresh.length || !saved ? `Impor ${fresh.length} transaksi` : "Tidak ada yang baru"}</button>}
          </div>
        </Modal>
      )}
    </>
  );
}
