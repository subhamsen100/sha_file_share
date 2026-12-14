import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { DICTS } from "@/lib/dicts";
import { LANGS, type Lang } from "@/lib/i18n";
import "../globals.css";

export const dynamicParams = false;
export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const d = DICTS[lang as Lang] ?? DICTS.en;
  return {
    title: `${d.business} – ${d.tagline}`,
    description: d.tagline,
    alternates: { languages: { en: "/", bn: "/bn", hi: "/hi" } },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2563eb" };

export default async function Root({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!LANGS.includes(lang as Lang)) notFound();
  return (
    <html lang={lang}>
      <body>{children}</body>
    </html>
  );
}
