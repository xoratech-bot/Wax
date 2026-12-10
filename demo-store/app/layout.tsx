import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import Link from 'next/link';
import { getLang } from '@/lib/i18n';
import { copy } from '@/lib/i18n-copy';
import { SearchIcon } from '@/lib/icons';
import LangSwitch from '@/lib/LangSwitch';
import './globals.css';

const font = Plus_Jakarta_Sans({ subsets: ['latin', 'latin-ext'], display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return {
    metadataBase: new URL(process.env.PUBLIC_ORIGIN ?? 'http://localhost:3001'),
    title: `Wax · ${copy[lang].storeName}`,
    description:
      lang === 'fr'
        ? 'Boutique fictive Wax : aucun paiement réel ni envoi de produit.'
        : 'Wax fictional store: no real payment is taken and nothing is shipped.',
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const t = copy[lang];
  return (
    <html lang={lang} className={font.className}>
      <body>
         <div className="demo-banner">
          <span className="demo-dot" aria-hidden="true" />
          {t.bannerA}
          <strong>{t.bannerStrong}</strong>
          {t.bannerB}
        </div>
        <header className="site-header">
          <div className="header-inner">
            <Link href="/" className="logo">
              <span className="logo-mark" aria-hidden>
                d
              </span>
              <span className="logo-text">{t.storeName}</span>
            </Link>
            <form action="/" method="get" className="search" role="search">
              <input type="search" name="q" placeholder={t.searchPlaceholder} aria-label={t.search} />
              <button type="submit" aria-label={t.search}>
                <SearchIcon />
              </button>
            </form>
            <LangSwitch lang={lang} label={t.switchLabel} />
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <div className="footer-inner">
            <div>
              <span className="logo-text">{t.storeName}</span>
              <p>{t.footerNote}</p>
            </div>
            <ul>
              {t.footerPerks.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </footer>
      </body>
    </html>
  );
}
