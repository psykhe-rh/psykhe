import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Roboto_Condensed, Pinyon_Script } from "next/font/google";
import { BRAND } from "@/lib/brand";
import "./globals.css";

const sans = Roboto_Condensed({ subsets: ["latin"], weight: ["300", "400", "500", "600"], variable: "--font-sans" });
const serif = Cormorant_Garamond({ subsets: ["latin"], weight: ["300", "400", "500", "600"], style: ["normal", "italic"], variable: "--font-serif" });
const script = Pinyon_Script({ subsets: ["latin"], weight: "400", variable: "--font-script" });

export const metadata: Metadata = {
  title: `${BRAND.name} · Anonymized AI, paid per use`,
  description: "Chat, image, video and music models on one key. Your wallet, IP and device never reach the model.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#0B1716" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${serif.variable} ${script.variable}`}>
      <head>
        {/* returning in the same session: no opening, and no flash of it before scripts run */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(sessionStorage.getItem("psykhe-intro-seen")==="1")document.documentElement.setAttribute("data-intro-seen","")}catch(e){}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
