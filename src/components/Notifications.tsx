"use client";

import { useEffect, useState } from "react";
import { pushOff, pushOn, pushState, type PushState } from "@/lib/push-device";

const TEXT: Record<PushState, string> = {
  loading: "Memeriksa...",
  on: "Aktif di perangkat ini.",
  off: "Belum aktif di perangkat ini.",
  blocked: "Notifikasi broke diblokir. Izinkan dulu di pengaturan perangkat atau browser, lalu buka halaman ini lagi.",
  install: "Di iPhone, buka broke di Safari, ketuk Bagikan, lalu Tambah ke Layar Utama. Nyalakan notifikasi dari aplikasi itu.",
  unsupported: "Browser ini tidak mendukung notifikasi.",
};

export function Notifications() {
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { pushState().then(setState, () => setState("unsupported")); }, []);

  async function flip() {
    setBusy(true);
    setErr("");
    try {
      if (state === "on") await pushOff();
      else setErr((await pushOn()) ?? "");
    } catch {
      setErr("Gagal mengubah notifikasi. Coba lagi.");
    }
    setState(await pushState().catch(() => "off" as const));
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm" role="status">{TEXT[state]}</p>
      {(state === "on" || state === "off") && <button type="button" disabled={busy} onClick={flip} className={state === "on" ? "btn" : "btn-primary"}>{busy ? "Sebentar..." : state === "on" ? "Matikan" : "Nyalakan notifikasi"}</button>}
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
    </div>
  );
}
