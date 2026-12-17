import type { Metadata, Viewport } from "next";
import { Nunito, Nunito_Sans } from "next/font/google";
import "./globals.css";

// Nunito: sans dengan ujung huruf membulat, terasa ramah, dipakai untuk judul dan angka besar.
// Nunito Sans: keluarga yang sama dengan ujung lebih tegas, supaya teks dan tabel tetap nyaman dibaca.
const display = Nunito({ subsets: ["latin"], variable: "--font-display-face", style: ["normal", "italic"], display: "swap" });
const body = Nunito_Sans({ subsets: ["latin"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  title: "myFinance",
  description: "Aplikasi keuangan pribadi",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0b0c" };

const themeScript = `try{var t=localStorage.getItem('theme');var d=t?t==='dark':true;document.documentElement.classList.toggle('dark',d);var p=localStorage.getItem('palette')||'malam';document.documentElement.setAttribute('data-palette',p)}catch(e){document.documentElement.setAttribute('data-palette','malam')}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
