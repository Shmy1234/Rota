import type { Metadata, Viewport } from "next";
import { display, mono, sans } from "./fonts";
import "./globals.css";

const THEME_SCRIPT = `try{var t=localStorage.getItem("rota-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){}`;

export const metadata: Metadata = {
  metadataBase: new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000"),
  title: { default: "Rota: offline shift scheduling with one verdict per claim", template: "%s · Rota" },
  description: "Two offline workers can claim the last shift. Only one can be confirmed. Explore seeded schedules and offline sync runs.",
  applicationName: "Rota",
  icons: { icon: [{ url: "/brand/favicon.svg", type: "image/svg+xml" }, { url: "/brand/favicon-32.png", sizes: "32x32" }, { url: "/brand/favicon-16.png", sizes: "16x16" }], apple: "/brand/apple-touch-icon.png" },
  openGraph: { title: "Rota", description: "Offline shift scheduling with one verdict per claim.", images: ["/brand/og.png"] },
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#fff5e7" }, { media: "(prefers-color-scheme: dark)", color: "#1b1512" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-bg text-ink">
        {children}
        <script dangerouslySetInnerHTML={{ __html: `if("serviceWorker"in navigator&&location.hostname!=="localhost"){navigator.serviceWorker.register("/sw.js")}` }} />
      </body>
    </html>
  );
}
