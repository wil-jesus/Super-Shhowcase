import type { Metadata } from "next";
import { Inter, Poppins } from "next/font/google";
import { Toaster } from "sonner";
import { Analytics } from "@vercel/analytics/react";
import "./globals.css";
import { SWRProvider } from "@/lib/swr-provider";
import { SelectionTray } from "@/components/musician/SelectionTray";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const poppins = Poppins({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-poppins" });

export const metadata: Metadata = {
  title: "Showcase — Contrate músicos para seu evento",
  description: "Plataforma de contratação de músicos e artistas para eventos",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className="dark">
      <body className={`${inter.variable} ${poppins.variable} font-body`}>
        <SWRProvider>
          {children}
          <SelectionTray />
          <Toaster position="bottom-right" richColors closeButton />
        </SWRProvider>
        <Analytics />
      </body>
    </html>
  );
}