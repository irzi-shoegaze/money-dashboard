"use client";

import { ChevronLeft, MessageCircle, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAssistant } from "@/components/Assistant";
import { backOf } from "@/components/Nav";

const icon = "size-11 grid place-items-center rounded-full text-ink active:bg-[var(--hover-strong)]";

/** Back on the pages that aren't in the tab bar: a home screen app has no browser button for it. */
export function PhoneBack() {
  const back = backOf(usePathname());
  return back ? <Link href={back} prefetch aria-label="Kembali" className={`${icon} md:hidden -ml-3 -mr-1`}><ChevronLeft size={26} strokeWidth={1.8} /></Link> : null;
}

export function PhoneActions() {
  const assistant = useAssistant();
  const path = usePathname();
  return (
    <div className="md:hidden flex -mr-2.5">
      <button type="button" onClick={assistant.toggle} aria-label="Tanya broke AI" className={icon}><MessageCircle size={22} strokeWidth={1.8} /></button>
      {!path.startsWith("/settings") && <Link href="/settings" prefetch aria-label="Pengaturan" className={icon}><Settings size={22} strokeWidth={1.8} /></Link>}
    </div>
  );
}
