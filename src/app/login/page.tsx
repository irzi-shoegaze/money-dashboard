"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { createClient } from "@/utils/supabase/client";

// Sign in with the email and password of your Supabase user. No sign-up here: accounts are made in Supabase.
// Or with a code from your email, for an account without a password or a forgotten one. The same email also has a link, which still works (/auth/callback).
// Rate limits and wrong-browser links were the common trouble with links alone; a code works in any tab.
export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [byEmail, setByEmail] = useState(false);
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "checking" | "error">("idle");
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState("");
  const [firstRun, setFirstRun] = useState<string | null>(null);
  const [devLogin, setDevLogin] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("error") === "link") {
      setByEmail(true);
      setState("error");
      setMessage("Tautan masuk itu tidak berhasil. Tiap tautan hanya berlaku sekali, sekitar satu jam, dan di browser tempat kamu memintanya. Minta email baru, atau masuk dengan password.");
    }
    fetch("/api/setup/first-run").then((r) => r.json()).then((b: { supabase?: string; devLogin?: boolean }) => {
      setFirstRun(b.supabase ?? null);
      setDevLogin(!!b.devLogin);
    }).catch(() => {});
  }, []);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setState("checking");
    const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return window.location.assign("/");
    setState("error");
    setMessage(error.code === "invalid_credentials" ? "Email atau password salah."
      : error.status === 429 ? "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi."
      : error.code === "email_not_confirmed" ? "Email ini belum dikonfirmasi di Supabase."
      : "Tidak bisa masuk. Periksa koneksimu lalu coba lagi.");
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    setState("sending");
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setState("error");
      setMessage(/rate limit|too many/i.test(error.message) ? "Batas email Supabase sudah tercapai. Versi gratisnya hanya mengirim beberapa email per jam. Tunggu dulu, atau masuk dengan password." : error.message);
    } else {
      setSent(true);
      setCode("");
      setState("sent");
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setState("checking");
    const { error } = await createClient().auth.verifyOtp({ email, token: code.replace(/\s/g, ""), type: "email" });
    if (error) {
      setState("error");
      setCode(""); // ready for the right one, not mixed in with the wrong one
      setMessage(/expired|invalid/i.test(error.message) ? "Kode itu tidak berhasil. Tiap kode hanya berlaku sekali, sekitar satu jam. Pakai kode terbaru atau minta email baru." : error.message);
    } else window.location.assign("/"); // a full load: the page cache may still hold "/" from before sign-in (a redirect back here)
  }

  return (
    <main className="min-h-screen grid place-items-center px-4 bg-canvas">
      <div className="w-full max-w-sm space-y-4">
      {byEmail && firstRun && (
        <section className="card p-5 space-y-2 text-sm">
          <p className="font-medium">Satu langkah sebelum memakai email</p>
          <p className="text-muted">Beri tahu Supabase alamat situs ini, supaya tautan di emailnya benar.</p>
          <ol className="space-y-1 list-decimal pl-5">
            <li>Buka <a className="underline underline-offset-2" href={firstRun}>URL Configuration di Supabase</a>.</li>
            <li>Isi Site URL dengan <code className="break-all">{window.location.origin}</code> lalu simpan.</li>
          </ol>
        </section>
      )}
      <form onSubmit={!byEmail ? signIn : sent ? verify : send} className="card p-8 space-y-5">
        <div>
          <Logo />
          <p className="text-sm text-muted mt-1">{!byEmail ? "Masuk dengan email dan password." : sent ? `Email sudah dikirim ke ${email}.` : "Masuk lewat email."}</p>
        </div>
        {!byEmail ? (
          <>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Email</span>
              <input type="email" name="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className="input w-full" /></label>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Password</span>
              <input type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="input w-full" /></label>
            <button disabled={state === "checking"} className="btn-primary w-full">{state === "checking" ? "Memeriksa..." : "Masuk"}</button>
            {state === "error" && <p role="alert" className="text-sm text-red-600">{message}</p>}
            <button type="button" onClick={() => { setByEmail(true); setState("idle"); }} className="block w-full text-center text-sm text-muted underline underline-offset-4">Lupa password? Masuk lewat email</button>
          </>
        ) : sent ? (
          <>
            <p className="text-sm">Buka tautan masuk di email itu, di browser ini. Kalau emailnya berisi kode, ketik di sini.</p>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ""))}
              placeholder="Kode"
              aria-label="Kode dari email"
              className="input w-full tabular tracking-[0.2em] text-center text-lg"
            />
            <button disabled={state === "checking" || code.replace(/\s/g, "").length < 6} className="btn-primary w-full">
              {state === "checking" ? "Memeriksa..." : "Masuk"}
            </button>
            {state === "error" && <p className="text-sm text-red-600">{message}</p>}
            <div className="flex justify-between text-sm">
              <button type="button" onClick={() => send()} disabled={state === "sending"} className="text-muted underline underline-offset-4">{state === "sending" ? "Mengirim..." : "Kirim email baru"}</button>
              <button type="button" onClick={() => { setSent(false); setState("idle"); }} className="text-muted underline underline-offset-4">Pakai email lain</button>
            </div>
          </>
        ) : (
          <>
            <input
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-label="Email"
              placeholder="kamu@contoh.com"
              className="input w-full"
            />
            <button disabled={state === "sending"} className="btn-primary w-full">
              {state === "sending" ? "Mengirim..." : "Kirim email masuk"}
            </button>
            {state === "error" && <p className="text-sm text-red-600">{message}</p>}
            <button type="button" onClick={() => { setByEmail(false); setState("idle"); }} className="block w-full text-center text-sm text-muted underline underline-offset-4">Masuk dengan password</button>
            {devLogin && (
              <button type="button" onClick={async () => (window.location.href = (await fetch("/auth/dev", { method: "POST" })).url)} className="block w-full text-center text-sm text-muted underline underline-offset-4">Skip login (dev only)</button>
            )}
          </>
        )}
      </form>
      </div>
    </main>
  );
}
