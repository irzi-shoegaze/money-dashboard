"use client";

import { Ban, NotebookPen, Repeat, ReceiptText, Trash2, Wand2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dropdown } from "@/components/Dropdown";
import { tagGoal } from "@/components/Goals";
import { CategoryIcon } from "@/components/Icons";
import { Merchant } from "@/components/Merchant";
import { Modal } from "@/components/Modal";
import { categoryOptions, emptyRule, RuleDialog, type Draft } from "@/components/RuleForm";
import { TagButton, TagChip, TagEditor } from "@/components/Tags";
import { toast } from "@/components/Toast";
import type { Category, Txn } from "@/lib/data";
import { displayName } from "@/lib/format";
import { createClient } from "@/utils/supabase/client";
import { useMoney } from "@/components/Money";

type Patch = Partial<Pick<Txn, "category_id" | "note" | "ignored" | "tags">> & { checked_at?: string };

export function TxnRow({ t, cats, allTags = [], goals = [], to }: { t: Txn; cats: Category[]; allTags?: string[]; goals?: { id: string; name: string }[]; to?: string }) {
  const { dayLabel, money, signed } = useMoney();
  const router = useRouter();
  const [ignored, setIgnored] = useState(t.ignored);
  const [noteOpen, setNoteOpen] = useState(!!t.note);
  const [catId, setCatId] = useState(t.category_id ?? "");
  const [goal, setGoal] = useState(t.goal_deposits?.goal_id ?? "");
  const [sheet, setSheet] = useState(false);
  const [rule, setRule] = useState<Draft | null>(null);
  const [tags, setTags] = useState(t.tags ?? []);
  const name = displayName(t);
  // A partner's shared row is read-only here: RLS lets you see it, not change it.
  const mine = !t.account?.owner_label;
  const cat = cats.find((c) => c.id === catId);
  const label = (id: string) => cats.find((c) => c.id === id)?.label ?? "Tanpa kategori";
  const options = [{ value: "", label: "Tanpa kategori", icon: <CategoryIcon size={26} /> }, ...categoryOptions(cats, catId)];
  // A new rule starts from this merchant ("Uber", not "UBER *TRIP 8812") and the category it has now.
  const newRule = (category_id = catId) => setRule(emptyRule({ match: t.merchant_name ?? t.name, category_id: category_id || null }));
  const ruleLink = (
    <button type="button" onClick={() => newRule()} className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-sm hover:bg-[var(--hover)]">
      <Wand2 size={16} className="text-muted" /> Buat aturan untuk {t.merchant_name ?? name}
    </button>
  );

  // Optimistic: the screen and the toast change at once, the write runs behind it, and a failure puts it back.
  // Only edits that change totals re-render the page from the server. RLS blocks with 0 rows, not an error.
  function save(patch: Patch, rollback: () => void, refresh = false) {
    createClient().from("transactions").update(patch).eq("id", t.id).select("id").then(({ data, error }) => {
      if (error || !data?.length) {
        rollback();
        toast("Gagal menyimpan. Coba lagi.");
      } else if (refresh) router.refresh();
    });
  }

  function setCategory(next: string) {
    const prev = catId;
    setCatId(next);
    // A category picked by hand is a checked one: "Is this right?" stops asking about it (checked_at, 0023).
    save({ category_id: next || null, checked_at: new Date().toISOString() }, () => setCatId(prev));
    toast(
      `${name} dipindah ke ${label(next)}`,
      () => {
        setCatId(prev);
        save({ category_id: prev || null }, () => setCatId(next));
      },
      next ? { label: "Selalu begini", run: () => newRule(next) } : undefined,
    );
  }

  function saveTags(next: string[]) {
    const prev = tags;
    setTags(next);
    save({ tags: next }, () => setTags(prev));
    toast(next.length ? `Tag ${name} disimpan` : `Tag ${name} dihapus`, () => {
      setTags(prev);
      save({ tags: prev }, () => setTags(next));
    });
  }

  // The photo goes first: if that fails the transaction stays, so nothing is left behind unseen.
  async function removePhoto() {
    const res = await fetch(`/api/receipts/${t.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) toast("Gagal menghapus foto. Coba lagi.");
    return !!res?.ok;
  }
  async function remove() {
    if (t.receipt_path && !(await removePhoto())) return;
    const { data, error } = await createClient().from("transactions").delete().eq("id", t.id).select("id");
    if (error || !data?.length) return toast("Gagal menghapus.");
    setSheet(false);
    toast(`${name} dihapus`);
    router.refresh();
  }

  // "This is a subscription": broke follows this charge from now on, even before it has repeated.
  async function markSubscription(frequency: string) {
    const res = await fetch("/api/recurring/mark", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ txn: t.id, frequency }) }).catch(() => null);
    if (!res?.ok) return toast("Gagal menandai. Coba lagi.");
    setSheet(false);
    toast(`${name} masuk daftar langganan`);
    router.refresh();
  }

  async function putInGoal(next: string) {
    const prev = goal, prevCat = catId, savings = cats.find((c) => c.key === "SAVINGS")?.id;
    setGoal(next);
    if (next && savings) setCatId(savings);
    if (!(await tagGoal(t, next, savings))) return setGoal(prev), setCatId(prevCat), toast("Gagal menyimpan. Coba lagi.");
    toast(next ? `Masuk ke ${goals.find((g) => g.id === next)?.name}` : "Dikeluarkan dari target");
    router.refresh();
  }

  function toggleIgnore() {
    const next = !ignored;
    setIgnored(next);
    save({ ignored: next }, () => setIgnored(!next), true);
    toast(next ? `${name} tidak dihitung lagi` : `${name} dihitung lagi`, () => {
      setIgnored(!next);
      save({ ignored: !next }, () => setIgnored(next), true);
    });
  }


  // Tapping the row opens its details; on narrow layouts that is also where the category and the actions are.

  return (
    <tr
      onClick={(e) => !(e.target as HTMLElement).closest("input,button,select,dialog") && setSheet(true)}
      className={`row-hover cursor-pointer ${ignored ? "text-muted" : ""}`}
    >
      <td className="pl-4 @2xl:pl-6 pr-2 py-2.5 w-full max-w-0 @2xl:w-auto @2xl:max-w-none">
        <div className="flex items-center gap-3">
          <Merchant name={name} logo={t.logo_url} color={cat?.color} icon={cat?.icon} />
          <div className="min-w-0">
            <div className="truncate font-medium @2xl:max-w-72">{name}</div>
            <div className="@2xl:hidden truncate text-[13px] text-muted">{label(catId)}{t.pending ? ", tertunda" : ""}</div>
            {to && <div className="text-xs text-muted">Ke {to}</div>}
            {t.my_amount != null && <div className="text-xs text-muted">Bagianmu {money(t.my_amount, t.currency)}</div>}
            {(t.pending || t.manual) && <div className="hidden @2xl:block text-xs text-muted">{t.pending ? "Tertunda" : mine ? "Dicatat sendiri" : `Dicatat ${t.account?.owner_label}`}</div>}
            {!!tags.length && <div className="flex flex-wrap gap-1 mt-1">{tags.map((g) => <TagChip key={g} tag={g} />)}</div>}
            {!mine && t.note && <div className="mt-1 text-xs text-muted">{t.note}</div>}
            {mine && noteOpen && (
              <input
                defaultValue={t.note ?? ""}
                autoFocus={!t.note}
                placeholder="Tambah catatan"
                aria-label={`Catatan ${name}`}
                onBlur={(e) => e.target.value !== (t.note ?? "") && (save({ note: e.target.value || null }, () => {}), toast("Catatan disimpan"))}
                className="mt-1 text-xs border-b border-line focus:border-ink w-56 max-w-full bg-transparent"
              />
            )}
          </div>
        </div>
      </td>
      <td className="px-2 py-3 hidden @2xl:table-cell">
        {mine ? <Dropdown
          variant="inline"
          label={`Kategori ${name}`}
          value={catId}
          options={options.map((o) => (o.value === catId ? { ...o, icon: <CategoryIcon icon={cat?.icon} color={cat?.color} size={30} /> } : o))}
          onChange={setCategory}
          searchable
          footer={ruleLink}
        /> : <span className="inline-flex items-center gap-2.5"><CategoryIcon icon={cat?.icon} color={cat?.color} size={30} />{label(catId)}</span>}
        {rule && <RuleDialog initial={rule} cats={cats} allTags={allTags} onClose={() => setRule(null)} onDone={(msg) => { setRule(null); toast(msg); router.refresh(); }} />}
      </td>
      <td className="px-2 py-3 hidden @2xl:table-cell">
        {mine && <div className="flex gap-1 text-muted">
          {t.receipt_path && <button title="Lihat struk" aria-label={`Lihat struk ${name}`} onClick={() => setSheet(true)} className="p-2.5 rounded-lg text-ink hover:bg-[var(--hover)]"><ReceiptText size={17} /></button>}
          {t.recurring_id && <Link href="/recurring" title="Pembayaran rutin" aria-label={`${name} pembayaran rutin`} className="p-2.5 rounded-lg hover:bg-[var(--hover)] hover:text-ink"><Repeat size={17} /></Link>}
          <TagButton tags={tags} all={allTags} label={`Tag ${name}`} onSave={saveTags} />
          <button title="Tambah catatan" aria-label={`Tambah catatan ke ${name}`} onClick={() => setNoteOpen(true)} className={`p-2.5 rounded-lg hover:bg-[var(--hover)] hover:text-ink ${t.note ? "text-ink" : ""}`}><NotebookPen size={17} /></button>
          <button
            title={ignored ? "Hitung lagi" : "Jangan dihitung"}
            aria-label={ignored ? `Hitung ${name} lagi` : `Jangan hitung ${name}`}
            aria-pressed={ignored}
            onClick={toggleIgnore}
            className={`p-2.5 rounded-lg hover:bg-[var(--hover)] ${ignored ? "text-bad" : "hover:text-ink"}`}
          >
            <Ban size={17} />
          </button>
          {t.manual && <button title="Hapus" aria-label={`Hapus ${name}`} onClick={remove} className="p-2.5 rounded-lg hover:bg-[var(--hover)] hover:text-bad"><Trash2 size={17} /></button>}
        </div>}
      </td>
      <td className={`pl-2 pr-4 @2xl:pr-6 py-2.5 text-right tabular font-semibold whitespace-nowrap ${t.amount < 0 ? "text-good" : ""} ${ignored ? "line-through text-muted" : ""}`}>
        {signed(t.amount, t.currency)}
        {sheet && renderSheet()}
      </td>
    </tr>
  );

  // A plain render function, not a component, so the inputs keep focus across re-renders.
  function renderSheet() {
    return (
      <Modal label={name} onClose={() => setSheet(false)} className="space-y-5">
        <div className="flex items-center gap-3">
          <Merchant name={name} logo={t.logo_url} color={cat?.color} icon={cat?.icon} />
          <div className="flex-1 min-w-0">
            <div className="font-medium truncate">{name}</div>
            <div className="text-xs text-muted">{dayLabel(t.date)}{t.account ? ` · ${t.account.name}${t.account.owner_label ? ` (${t.account.owner_label})` : ""}` : ""}</div>
          </div>
          <span className={`tabular font-semibold ${t.amount < 0 ? "text-good" : ""}`}>{signed(t.amount, t.currency)}</span>
          <button type="button" aria-label="Tutup" onClick={() => setSheet(false)} className="p-2.5 -mr-2 rounded-full hover:bg-[var(--hover)]"><X size={18} /></button>
        </div>
        {mine ? (
          <>
            {t.receipt_path && (
              <div className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <a href={`/api/receipts/${t.id}`} target="_blank" rel="noreferrer"><img src={`/api/receipts/${t.id}`} alt={`Struk ${name}`} className="w-full max-h-72 object-contain rounded-2xl bg-canvas" /></a>
                {!!t.receipt_items?.length && (
                  <ul className="text-sm space-y-1">
                    {t.receipt_items.map((x, i) => <li key={i} className="flex justify-between gap-3"><span className="truncate">{x.qty && x.qty !== 1 ? `${x.qty} x ` : ""}{x.name}</span>{x.price != null && <span className="tabular text-muted">{money(x.price, t.currency)}</span>}</li>)}
                  </ul>
                )}
                <button type="button" onClick={async () => { if (await removePhoto()) { toast("Foto dihapus"); router.refresh(); } }} className="text-sm text-muted underline underline-offset-2 hover:text-bad">Hapus foto</button>
              </div>
            )}
            <div className="space-y-1.5">
              <span className="block text-sm font-medium">Kategori</span>
              <Dropdown label="Kategori" value={catId} options={options} onChange={setCategory} placeholder="Tanpa kategori" searchable footer={ruleLink} />
            </div>
            {!!goals.length && t.amount > 0 && !t.recurring_id && (
              <div className="space-y-1.5">
                <span className="block text-sm font-medium">Target menabung</span>
                <Dropdown label="Target menabung" value={goal} onChange={putInGoal} placeholder="Bukan setoran target" options={[{ value: "", label: "Bukan setoran target" }, ...goals.map((g) => ({ value: g.id, label: g.name }))]} />
              </div>
            )}
            <div className="space-y-1.5">
              <span className="block text-sm font-medium">Tag</span>
              <TagEditor value={tags} onChange={saveTags} all={allTags} />
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Catatan</span>
              <input
                defaultValue={t.note ?? ""}
                placeholder="Tambah catatan"
                onBlur={(e) => e.target.value !== (t.note ?? "") && (save({ note: e.target.value || null }, () => {}), toast("Catatan disimpan"))}
                className="select"
              />
            </label>
            {t.amount > 0 && (t.recurring_id ? (
              <p className="text-sm text-muted">Bagian dari pembayaran rutin. <Link href="/recurring" className="text-ink underline underline-offset-2">Lihat</Link></p>
            ) : (
              <div className="space-y-1.5">
                <span className="block text-sm font-medium">Ini langganan yang ditagih</span>
                <div className="flex flex-wrap gap-2">
                  {([["MONTHLY", "Tiap bulan"], ["QUARTERLY", "Tiap 3 bulan"], ["ANNUALLY", "Tiap tahun"]] as const).map(([f, l]) => <button key={f} type="button" onClick={() => markSubscription(f)} className="btn text-sm">{l}</button>)}
                </div>
              </div>
            ))}
            <button onClick={toggleIgnore} className="btn w-full !py-2.5">{ignored ? "Hitung lagi" : "Jangan dihitung"}</button>
            {t.manual && <button onClick={remove} className="btn w-full !py-2.5 text-bad">Hapus transaksi</button>}
          </>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2.5"><CategoryIcon icon={cat?.icon} color={cat?.color} size={26} />{label(catId)}</div>
            {!!tags.length && <div className="flex flex-wrap gap-1">{tags.map((g) => <TagChip key={g} tag={g} />)}</div>}
            {t.note && <p className="text-muted">{t.note}</p>}
            <p className="text-xs text-muted">Dibagikan {t.account?.owner_label}. Hanya pemiliknya yang bisa mengubah.</p>
          </div>
        )}
      </Modal>
    );
  }
}
