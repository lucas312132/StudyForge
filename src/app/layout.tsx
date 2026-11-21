import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "StudyForge AI", template: "%s · StudyForge AI" },
  description: "Envie o PDF do edital e receba o edital verticalizado, com pesos, plano de estudo e revisões.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get("sf_theme")?.value === "light" ? "light" : "dark";
  return (
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable} ${theme === "dark" ? "dark" : ""} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
