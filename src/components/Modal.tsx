"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { toastHost } from "@/components/Toast";

// Native modal <dialog>: focus trap, Escape, inert page and the top layer come from the browser.
// Bottom sheet on phones, centred card from md up (or always a sheet with `sheet`). Focus goes back to the trigger on close.
export function Modal({ label, onClose, sheet = false, className = "", children }: { label: string; onClose: () => void; sheet?: boolean; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const back = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) {
      back.current = document.activeElement as HTMLElement | null;
      d.showModal();
      // showModal focuses the first control; React's autoFocus ran while the dialog was still hidden.
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    const drop = toastHost(d);
    // iPhone lays its keyboard over the page: the dialog shrinks to what's still visible, so the save button stays above it.
    const vv = window.visualViewport;
    const fit = () => {
      if (!vv || vv.scale > 1.01) return;
      d.style.height = `${vv.height}px`;
      d.style.top = `${vv.offsetTop}px`;
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      drop();
      back.current?.focus();
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      // A click on the dialog itself (not the panel) is a click on the dimmed backdrop.
      onClick={(e) => (e.stopPropagation(), e.target === e.currentTarget && onClose())}
      className={`fixed inset-0 m-0 p-0 size-full max-w-none max-h-none bg-transparent open:grid ${sheet ? "place-items-end" : "place-items-end md:place-items-center"} text-left font-normal whitespace-normal text-ink backdrop:bg-[var(--backdrop)] backdrop:animate-[fade_.15s_ease-out]`}
    >
      <div className={`relative w-full bg-surface ${sheet ? "rounded-t-3xl" : "md:max-w-md rounded-t-3xl md:rounded-3xl"} p-5 md:p-6 max-md:pt-7 pb-[max(20px,env(safe-area-inset-bottom))] md:pb-6 shadow-2xl max-h-[94%] md:max-h-[90%] overflow-y-auto overscroll-contain animate-[sheet_.26s_cubic-bezier(.16,1,.3,1)] ${className}`}>
        <span aria-hidden className="md:hidden absolute top-2.5 left-1/2 -translate-x-1/2 h-1 w-9 rounded-full bg-ink/20" />
        {children}
      </div>
    </dialog>,
    document.body,
  );
}
