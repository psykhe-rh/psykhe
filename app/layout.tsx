import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { BRAND } from "@/lib/brand";
import "./globals.css";

// Helvetica, bold against thin. Apple devices have it; elsewhere Inter stands in with the same two weights.
const fallback = Inter({ subsets: ["latin"], weight: ["200", "300", "400", "700"], variable: "--font-fallback" });

export const metadata: Metadata = {
  title: `${BRAND.name} · Anonymized AI, paid per use`,
  description: "Chat, image, video and music models on one key. Your wallet, IP and device never reach the model.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#0B1716" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={fallback.variable}>
      <head>
        {/* returning in the same session: no opening, and no flash of it before scripts run */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(sessionStorage.getItem("psykhe-intro-seen")==="1")document.documentElement.setAttribute("data-intro-seen","")}catch(e){}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
