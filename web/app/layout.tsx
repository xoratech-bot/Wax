import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { getLang } from "./i18n";
import { keywords, pageMetadata, SITE_URL } from "./seo";
import "./globals.css";
import "./blocks.css";
import "./brand.css"; // Pacifique palette: keep it last so it wins over the two files above.

// Brand font for the wordmark, headings and the dashboard (variable font, all weights).
const inter = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-inter",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(SITE_URL),
    keywords,
    ...pageMetadata("home", await getLang()),
  };
}

// Browser UI colour: ink in dark mode, white in light mode.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0D1117" },
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Screen readers pick their voice from this, so it follows the visitor's language.
  const lang = await getLang();
  return (
    <html lang={lang} className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}