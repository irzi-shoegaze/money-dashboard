"use client";

/* eslint-disable @next/next/no-img-element */
import { Camera, ImageUp, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dropdown } from "@/components/Dropdown";
import { Modal } from "@/components/Modal";
import { useMoney } from "@/components/Money";
import { categoryOptions } from "@/components/RuleForm";
import { toast } from "@/components/Toast";
import type { Category } from "@/lib/data";
import type { Receipt, ReceiptItem } from "@/lib/receipt";
import type { Queued } from "@/lib/receipt-queue";
import { createClient } from "@/utils/supabase/client";

type Acct = { id: string; label: string };
type Queue = { items: Queued[]; online: boolean };
type Reader = { provider: string | null; local?: boolean; reason?: string; queue?: { label: string; online: boolean } };
const LAST = "receipt-account";
const localToday = () => new Date().toLocaleDateString("en-CA");

// Smaller and re-drawn as JPEG here in the browser: quick to send, and the photo's hidden data (place, phone) is gone.
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * scale));
  c.height = Math.max(1, Math.round(bmp.height * scale));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  for (const q of [0.85, 0.7, 0.5]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));
    if (b && b.size < 3_000_000) return b;
  }
  throw new Error("too big");
}
const dataUrl = (b: Blob) => new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = fail; r.readAsDataURL(b); });

// "Tambah dari foto": choose or take a photo, press read (only then is it sent, to the AI named on the button), check every
// field, save. Skipping the AI keeps the photo and leaves the fields to you. On a hosted copy the photo can also wait in line
// for Claude on your own computer; what it read shows up under the button, to check and save.
export function ReceiptCapture({ accounts, cats, primary = false, queueOnly = false, photoOnly = false, onClose }: { accounts: Acct[]; cats: Category[]; primary?: boolean; queueOnly?: boolean; photoOnly?: boolean; onClose?: () => void }) {
  const { currency: home, typed, parseAmount, money, dayLabel } = useMoney();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"pick" | "reading" | "form">("pick");
  const [photo, setPhoto] = useState<{ blob?: Blob; url: string; queue?: string } | null>(null);
  const [line, setLine] = useState<Queue>({ items: [], online: false });
  const [reader, setReader] = useState<Reader | null>(null);
  const [warn, setWarn] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [same, setSame] = useState("");
  const abort = useRef<AbortController | null>(null);
  const camera = useRef<HTMLInputElement>(null), picker = useRef<HTMLInputElement>(null);
  const blank = { name: "", amount: "", date: "", out: true, account: "cash", category: "", currency: home, note: "", items: [] as ReceiptItem[] };
  const [f, setF] = useState(blank);
  const options = [...accounts.map((a) => ({ value: a.id, label: a.label })), ...(accounts.some((a) => /^(tunai|cash)$/i.test(a.label)) ? [] : [{ value: "cash", label: "Tunai" }])];

  useEffect(() => {
    if (!open || reader) return;
    fetch("/api/receipts/read").then((r) => (r.ok ? r.json() : null)).then((r) => setReader(r ?? { provider: null, reason: "Isi datanya manual." })).catch(() => setReader({ provider: null, reason: "Isi datanya manual." }));
  }, [open, reader]);

  const loadLine = useCallback(() => fetch("/api/receipts/queue").then((r) => (r.ok ? r.json() : null)).then((r: Queue | null) => { if (r) setLine(r); }).catch(() => {}), []);
  useEffect(() => { if (!photoOnly) void loadLine(); }, [loadLine, photoOnly]);
  const pending = line.items.some((i) => i.status === "waiting" || i.status === "reading");
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => { if (!document.hidden) void loadLine(); }, line.online ? 5000 : 30_000);
    return () => clearInterval(t);
  }, [pending, line.online, loadLine]);

  const show = (n: number, cur: string) => (cur === "IDR" ? typed(String(Math.round(n))) : String(n).replace(".", ","));
  const account = () => {
    let last = "";
    try { last = localStorage.getItem(LAST) ?? ""; } catch {}
    return options.some((o) => o.value === last) ? last : options[0].value;
  };

  function close() {
    abort.current?.abort();
    if (photo) URL.revokeObjectURL(photo.url);
    setOpen(false); setStep("pick"); setPhoto(null); setReader(null); setWarn(""); setErr(""); setSame(""); setBusy(false); setF(blank);
    onClose?.();
  }
  async function choose(file?: File) {
    if (!file) return;
    setErr("");
    try {
      const blob = await shrink(file);
      if (photo) URL.revokeObjectURL(photo.url);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setErr("File itu tidak bisa dibuka sebagai gambar. Pakai JPG atau PNG.");
    }
  }
  async function later() {
    if (!photo?.blob) return;
    setBusy(true); setErr("");
    const form = new FormData();
    form.set("photo", photo.blob, "struk.jpg");
    const res = await fetch("/api/receipts/queue", { method: "POST", body: form }).catch(() => null);
    if (!res?.ok) return setBusy(false), setErr(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Gagal menyimpan foto. Coba lagi.");
    toast(reader?.queue?.online ? "Claude sedang membaca fotonya" : "Foto masuk antrean. Claude membacanya saat laptopmu menyala");
    close();
    void loadLine();
  }
  async function act(id: string, method: "POST" | "DELETE") {
    const res = await fetch(`/api/receipts/queue/${id}`, { method }).catch(() => null);
    if (!res?.ok) toast("Gagal. Coba lagi.");
    void loadLine();
  }
  // Opens a photo from the line in the same form, filled in when it has been read.
  function check(q: Queued) {
    setPhoto({ url: `/api/receipts/queue/${q.id}`, queue: q.id });
    if (q.receipt) fill(q.receipt); else manual();
    setOpen(true);
  }
  function fill(r: NonNullable<Queued["receipt"]>) {
    setF({ ...blank, name: r.merchant ?? "", amount: r.total ? show(r.total, r.currency) : "", date: r.date ?? "", out: r.direction === "out", account: account(), category: r.category_id ?? "", currency: r.currency, items: r.items });
    const missing = [!r.merchant && "nama", !r.total && "jumlah", !r.date && "tanggal"].filter(Boolean);
    setWarn(missing.length ? `Bagian ini tidak terbaca, tolong isi: ${missing.join(", ")}.` : "");
    setStep("form");
  }
  const manual = (why = "") => { setF({ ...blank, account: account() }); setWarn(why); setStep("form"); };

  async function read() {
    if (!photo?.blob) return;
    setStep("reading");
    abort.current = new AbortController();
    try {
      const res = await fetch("/api/receipts/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: await dataUrl(photo.blob) }), signal: abort.current.signal });
      const body = (await res.json().catch(() => null)) as { receipt?: Receipt & { category_id: string | null }; error?: string } | null;
      if (!res.ok || !body?.receipt) return manual(body?.error ?? "Gagal membaca foto. Isi manual, fotonya tetap disimpan.");
      fill(body.receipt);
    } catch {
      if (!abort.current?.signal.aborted) manual("Gagal membaca foto. Isi manual, fotonya tetap disimpan.");
    }
  }

  const amount = Math.abs(f.currency === "IDR" ? Number(f.amount.replace(/\D/g, "")) : parseAmount(f.amount)) || 0;
  // The same amount on the same day is often the same purchase, already imported or typed in.
  useEffect(() => {
    setSame("");
    if (step !== "form" || !amount || !f.date) return;
    const t = setTimeout(async () => {
      const { data } = await createClient().from("transactions").select("name").eq("date", f.date).eq("amount", f.out ? amount : -amount).limit(1);
      if (data?.length) setSame(data[0].name as string);
    }, 400);
    return () => clearTimeout(t);
  }, [step, amount, f.date, f.out]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!photo) return;
    if (!f.name.trim()) return setErr("Isi namanya dulu.");
    if (!amount) return setErr("Isi jumlahnya dulu.");
    if (!f.date) return setErr("Isi tanggalnya dulu.");
    setBusy(true); setErr("");
    const form = new FormData();
    if (photo.queue) form.set("queue", photo.queue);
    else form.set("photo", photo.blob!, "struk.jpg");
    form.set("fields", JSON.stringify({ name: f.name, amount, out: f.out, date: f.date, currency: f.currency, account_id: f.account, category_id: f.category || null, note: f.note || null, items: f.items.filter((i) => i.name.trim()) }));
    const res = await fetch("/api/receipts", { method: "POST", body: form }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { error?: string } | null;
    if (!res?.ok) return setBusy(false), setErr(body?.error ?? "Gagal menyimpan. Coba lagi.");
    try { localStorage.setItem(LAST, f.account); } catch {}
    toast(`${f.name.trim()} dicatat, ${money(amount, f.currency)}`);
    close();
    void loadLine();
    router.refresh();
  }
  const item = (i: number, patch: Partial<ReceiptItem>) => setF({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  return (
    <>
      {!queueOnly && <button type="button" onClick={() => setOpen(true)} className={`${primary ? "btn-primary" : "btn"} inline-flex items-center gap-1.5`}><Camera size={16} /> Tambah dari foto</button>}
      {!photoOnly && !!line.items.length && (
        <section className="card w-full p-4 text-left" aria-label="Antrean struk">
          <p className="text-sm font-medium">Antrean struk</p>
          {pending && <p className="text-sm text-muted">{line.online ? "Claude di komputermu sedang membacanya." : "Dibaca saat laptopmu menyala dan tersambung."}</p>}
          <ul className="mt-2">
            {line.items.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center gap-3 border-t border-line py-3 last:pb-0">
                <img src={`/api/receipts/queue/${q.id}`} alt="" loading="lazy" className="size-11 shrink-0 rounded-lg object-cover bg-canvas" />
                <span className="min-w-0 flex-1 basis-40 text-sm">
                  <span className="block truncate font-medium">{q.receipt?.merchant ?? "Foto struk"}{q.receipt?.total ? `, ${money(q.receipt.total, q.receipt.currency)}` : ""}</span>
                  <span className="block text-muted">{q.status === "ready" ? "Sudah dibaca, belum disimpan" : q.status === "failed" ? q.error : q.status === "reading" ? "Sedang dibaca" : "Menunggu"}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {q.status === "failed" && <button type="button" onClick={() => act(q.id, "POST")} className="btn">Coba lagi</button>}
                  <button type="button" onClick={() => check(q)} className={q.status === "ready" ? "btn-primary" : "btn"}>{q.status === "ready" ? "Cek dan simpan" : "Isi manual"}</button>
                  <button type="button" aria-label="Hapus foto dari antrean" onClick={() => { if (window.confirm("Hapus foto ini dari antrean?")) void act(q.id, "DELETE"); }} className="p-2 rounded-full text-muted hover:text-bad"><X size={16} /></button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {open && (
        <Modal label="Tambah dari foto" onClose={close}>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="card-title">{step === "form" ? "Cek sebelum disimpan" : "Tambah dari foto"}</div>
              <button type="button" aria-label="Tutup" onClick={close} className="p-2 -mr-2 rounded-full hover:bg-[var(--hover)]"><X size={18} /></button>
            </div>
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={picker} data-testid="receipt-file" type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />

            {step === "pick" && (
              <>
                {photo ? <img src={photo.url} alt="Foto yang dipilih" className="w-full max-h-80 object-contain rounded-2xl bg-canvas" /> : <p className="text-sm text-muted">Struk kertas atau screenshot bukti bayar QRIS dan e-wallet.</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => camera.current?.click()} className="btn inline-flex items-center gap-1.5 md:hidden"><Camera size={15} /> {photo ? "Foto ulang" : "Ambil foto"}</button>
                  <button type="button" onClick={() => picker.current?.click()} className="btn inline-flex items-center gap-1.5"><ImageUp size={15} /> {photo ? "Ganti gambar" : "Pilih gambar"}</button>
                </div>
                {photo && !reader && <p className="text-sm text-muted">Mengecek AI yang siap...</p>}
                {photo && reader && (
                  <div className="space-y-3 border-t border-line pt-4">
                    <p className="text-sm text-muted">
                      {reader.provider
                        ? reader.local ? "Foto dibaca model di komputermu sendiri." : `Foto ini akan dikirim ke ${reader.provider} hanya untuk dibaca. Kalau tidak mau, isi manual.`
                        : reader.queue ? `Foto disimpan di database pribadimu, lalu dikirim ke ${reader.queue.label} di komputermu hanya untuk dibaca. ${reader.queue.online ? "Komputermu sedang tersambung." : "Komputermu sedang mati, jadi fotonya menunggu dulu."}`
                        : <>{reader.reason} <Link href="/connect-ai" className="underline underline-offset-2">Hubungkan AI</Link></>}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {reader.provider && <button type="button" onClick={read} className="btn-primary">Baca dengan {reader.provider}</button>}
                      {reader.queue && <button type="button" disabled={busy} onClick={later} className={reader.provider ? "btn" : "btn-primary"}>{busy ? "Menyimpan..." : `${reader.queue.online ? "Baca" : "Baca nanti"} dengan ${reader.queue.label}${reader.provider ? " di komputer" : ""}`}</button>}
                      <button type="button" onClick={() => manual()} className={reader.provider || reader.queue ? "btn" : "btn-primary"}>Isi manual</button>
                    </div>
                  </div>
                )}
              </>
            )}

            {step === "reading" && (
              <div className="space-y-4" role="status" aria-live="polite">
                {photo && <img src={photo.url} alt="" className="w-full max-h-60 object-contain rounded-2xl bg-canvas opacity-60" />}
                <div className="h-1.5 rounded-full bg-line overflow-hidden"><div className="h-full w-1/3 rounded-full bg-brand animate-[slide_1.2s_ease-in-out_infinite]" /></div>
                <p className="text-sm text-muted">Membaca foto. Biasanya kurang dari satu menit.</p>
                <button type="button" onClick={() => { abort.current?.abort(); manual(); }} className="btn">Isi manual saja</button>
              </div>
            )}

            {step === "form" && (
              <form onSubmit={save} className="space-y-4">
                {photo && <a href={photo.url} target="_blank" rel="noreferrer" title="Buka foto"><img src={photo.url} alt="Foto struk" className="w-full max-h-48 object-contain rounded-2xl bg-canvas" /></a>}
                {warn && <p role="alert" className="text-sm rounded-xl bg-amber-50 px-3 py-2">{warn}</p>}
                <div className="grid grid-cols-2 gap-1 p-1 bg-canvas rounded-full text-sm">
                  {[true, false].map((out) => (
                    <button key={String(out)} type="button" aria-pressed={f.out === out} onClick={() => setF({ ...f, out })} className={`rounded-full py-1.5 ${f.out === out ? "bg-surface shadow-sm font-medium" : "text-muted"}`}>{out ? "Uang keluar" : "Uang masuk"}</button>
                  ))}
                </div>
                <label className="block space-y-1.5"><span className="text-sm font-medium">Nama</span>
                  <input data-autofocus name="merchant" value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="mis. Indomaret" className="select" /></label>
                <div className="grid grid-cols-[5.5rem_1fr_1fr] gap-3">
                  <label className="block space-y-1.5"><span className="text-sm font-medium">Mata uang</span>
                    <input name="currency" value={f.currency} maxLength={3} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} className="select" /></label>
                  <label className="block space-y-1.5"><span className="text-sm font-medium">Jumlah</span>
                    <input name="total" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: f.currency === "IDR" ? typed(e.target.value) : e.target.value })} placeholder="0" className="select tabular" /></label>
                  <label className="block space-y-1.5"><span className="text-sm font-medium">Tanggal</span>
                    <input name="date" type="date" value={f.date} max={localToday()} onChange={(e) => setF({ ...f, date: e.target.value })} className="select tabular !px-2" /></label>
                </div>
                {same && <p className="text-sm rounded-xl bg-amber-50 px-3 py-2">Sudah ada {same} dengan jumlah yang sama di {dayLabel(f.date)}. Pastikan ini bukan transaksi yang sama.</p>}
                <div className="space-y-1.5"><span className="block text-sm font-medium">Kategori</span>
                  <Dropdown label="Kategori" value={f.category} onChange={(category) => setF({ ...f, category })} placeholder="Tanpa kategori" options={categoryOptions(cats, f.category)} searchable /></div>
                <div className="space-y-1.5"><span className="block text-sm font-medium">Dari akun</span>
                  <Dropdown label="Akun" value={f.account} onChange={(a) => setF({ ...f, account: a })} placeholder="Pilih akun" options={options} /></div>
                {!!f.items.length && (
                  <details className="rounded-xl border border-line px-3 py-2">
                    <summary className="text-sm font-medium cursor-pointer">{f.items.length} barang</summary>
                    <ul className="mt-2 space-y-2">
                      {f.items.map((x, i) => (
                        <li key={i} className="flex gap-2 items-center">
                          <input aria-label={`Barang ${i + 1}`} value={x.name} onChange={(e) => item(i, { name: e.target.value })} className="select !py-1.5 flex-1 min-w-0" />
                          <input aria-label={`Harga barang ${i + 1}`} inputMode="decimal" value={x.price == null ? "" : show(x.price, f.currency)} onChange={(e) => { const n = f.currency === "IDR" ? Number(e.target.value.replace(/\D/g, "")) : parseAmount(e.target.value); item(i, { price: n > 0 ? n : null }); }} className="select !py-1.5 !w-28 tabular text-right" />
                          <button type="button" aria-label={`Hapus ${x.name}`} onClick={() => setF({ ...f, items: f.items.filter((_, j) => j !== i) })} className="p-1.5 rounded-full text-muted hover:text-bad"><X size={15} /></button>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <label className="block space-y-1.5"><span className="text-sm font-medium">Catatan <span className="text-muted font-normal">(opsional)</span></span>
                  <input value={f.note} maxLength={500} onChange={(e) => setF({ ...f, note: e.target.value })} className="select" /></label>
                {err && <p role="alert" className="text-sm text-bad">{err}</p>}
                <button disabled={busy} className="btn-primary w-full !py-2.5">{busy ? "Menyimpan..." : "Simpan transaksi"}</button>
              </form>
            )}
            {step !== "form" && err && <p role="alert" className="text-sm text-bad">{err}</p>}
          </div>
        </Modal>
      )}
    </>
  );
}
