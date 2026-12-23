"use client";

import { useState } from "react";
import { toast } from "@/components/Toast";

// The file goes to the share sheet on a phone: a home screen app has no download list, so a plain link would get stuck there.
export function ExportCsv() {
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const res = await fetch("/api/export");
      if (!res.ok) throw new Error(String(res.status));
      const name = res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "broke.csv";
      const file = new File([await res.blob()], name, { type: "text/csv" });
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return;
        } catch (e) {
          if ((e as Error).name === "AbortError") return; // closed the sheet
        }
      }
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      toast("CSV diunduh");
    } catch {
      toast("Gagal mengekspor. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }
  return <button type="button" onClick={run} disabled={busy} title="Semua transaksimu, tanpa foto struk" className="hit text-ink underline underline-offset-2 hover:opacity-70 disabled:opacity-50">{busy ? "Menyiapkan..." : "Ekspor CSV"}</button>;
}
