import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { Suspense } from "react";
import { AppShell } from "@/src/components/AppShell";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ehit Le Ehit",
  description: "Privacy-first women-only online support space and multilingual safety tools.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={geistSans.variable}>
      <body>
        <Suspense fallback={<div style={{ minHeight: "100vh", background: "#F7F5F0" }} />}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
