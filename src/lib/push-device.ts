// This browser's side of notifications: ask, sign up, switch off.

export type PushState = "loading" | "on" | "off" | "blocked" | "install" | "unsupported";

const registration = () => navigator.serviceWorker?.getRegistration("/") ?? Promise.resolve(undefined);
const save = (sub: PushSubscription, hello: boolean) =>
  fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...sub.toJSON(), hello }) });

export async function pushState(): Promise<PushState> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    // iPhone only offers notifications to a site opened from the home screen. iPadOS says it's a Mac, but has touch.
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    return ios && !matchMedia("(display-mode: standalone)").matches ? "install" : "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted") return "off";
  return (await save(sub, false).catch(() => null))?.ok ? "on" : "off"; // tells the server again, in case it forgot this device
}

/** Call straight from a tap: browsers only show the question then. Returns what went wrong, or null. */
export async function pushOn(): Promise<string | null> {
  if ((await Notification.requestPermission()) !== "granted") return "Izin notifikasi belum diberikan.";
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const reg = await navigator.serviceWorker.ready;
  const { key } = (await (await fetch("/api/push")).json()) as { key?: string };
  if (!key) return "Gagal menyalakan notifikasi. Coba lagi.";
  const raw = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const opts = { userVisibleOnly: true, applicationServerKey: raw };
  // A sign-up made with other keys (an older copy of the site) can't be reused.
  const sub = await reg.pushManager.subscribe(opts).catch(async () => {
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    return reg.pushManager.subscribe(opts);
  });
  const res = await save(sub, true);
  return res.ok ? null : ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Gagal menyalakan notifikasi. Coba lagi.";
}

/** Also on sign-out, so this phone stops getting that person's notifications. */
export async function pushOff() {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => null);
  await sub.unsubscribe();
}
