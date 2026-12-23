import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "broke",
  description: "Ke mana uangmu pergi.",
  appleWebApp: { capable: true, title: "broke", statusBarStyle: "default" },
  // Next only writes the newer "mobile-web-app-capable"; older iPhones read this one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

// cover: the page reaches under the home indicator, and the tab bar pads itself for it.
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#eff1ea" }, { media: "(prefers-color-scheme: dark)", color: "#11130d" }],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before paint; no attribute means follow the system. */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}` }} />
      </head>
      <body className={`${figtree.variable} antialiased`}>{children}</body>
    </html>
  );
}
