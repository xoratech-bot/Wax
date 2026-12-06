import Link from 'next/link';
import Price from '@/lib/Price';
import ProductImage from '@/lib/ProductImage';
import { db } from '@/lib/db';
import { cleanAffiliate, discountPercent, formatUSD, withQuery } from '@/lib/format';
import { BoltIcon, ReturnIcon, ShieldIcon, TruckIcon } from '@/lib/icons';
import { getLang } from '@/lib/i18n';
import { categoryName, copy, productName, type Lang } from '@/lib/i18n-copy';
import type { Product } from '@/lib/types';

export const dynamic = 'force-dynamic';

const fold = (s: string, lang: Lang) => s.toLocaleLowerCase(lang === 'fr' ? 'fr-FR' : 'en-US');
const matches = (p: Product, q: string, lang: Lang) =>
  [p.name, productName('fr', p.slug, p.name), p.brand, p.category, categoryName(lang, p.category)].some(
    (s) => fold(s, lang).includes(fold(q, lang)),
  );

export default async function Home({ searchParams }: { searchParams: Promise<{ aff?: string; category?: string; kategori?: string; q?: string }> }) {
  const sp = await searchParams;
  const lang: Lang = await getLang();
  const t = copy[lang];
  const aff = cleanAffiliate(sp.aff);
  const q = (sp.q ?? '').trim().slice(0, 60);
  const all = await db().listProducts();
  const categories = [...new Set(all.map((p) => p.category))];
  // `kategori` is the old name of the parameter: still accepted so old links keep working.
  const wanted = sp.category ?? sp.kategori ?? '';
  const active = categories.includes(wanted) ? wanted : null;
  const products = all.filter((p) => (!active || p.category === active) && (!q || matches(p, q, lang)));
  // The hero shows the biggest discount right now (the demo's price drop), or the first product.
  const featured = [...all].sort((a, b) => discountPercent(b.price, b.base_price) - discountPercent(a.price, a.base_price))[0];
  const featuredOff = featured ? discountPercent(featured.price, featured.base_price) : 0;

  return (
    <>
      <nav className="cat-bar" aria-label={t.categories}>
        <Link href={withQuery('/', { aff })} aria-current={active || q ? undefined : 'page'}>
          {t.allProducts}
        </Link>
        {categories.map((c) => (
          <Link key={c} href={withQuery('/', { aff, category: c })} aria-current={c === active ? 'page' : undefined}>
            {categoryName(lang, c)}
          </Link>
        ))}
      </nav>

      {!active && !q && featured && (
        <section className="hero">
          <div className="hero-copy">
            <p className="hero-kicker">{featuredOff > 0 ? t.kickerDrop(featuredOff) : t.kickerDefault}</p>
            <h1>{t.heroTitle}</h1>
            <p className="hero-sub">
              {productName(lang, featured.slug, featured.name)}
              {featuredOff > 0 ? (
                <>
                  {' '}
                  <s>{formatUSD(featured.base_price, lang)}</s> <strong>{formatUSD(featured.price, lang)}</strong>
                </>
              ) : (
                <>
                  {' '}
                  {t.heroNow} {formatUSD(featured.price, lang)}
                </>
              )}
            </p>
            <Link href={withQuery(`/products/${featured.slug}`, { aff })} className="hero-cta">
              {t.heroCta}
            </Link>
          </div>
          <div className="hero-art">
            <ProductImage slug={featured.slug} name={productName(lang, featured.slug, featured.name)} emoji={featured.emoji} size="big" />
          </div>
        </section>
      )}

      {!active && !q && (
        <ul className="trust">
          {[TruckIcon, BoltIcon, ReturnIcon, ShieldIcon].map((Icon, i) => (
            <li key={i}>
              <Icon />
              <span>
                <strong>{t.trust[i][0]}</strong>
                {t.trust[i][1]}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="section-head">
        <h2>{q ? t.results(q) : active ? categoryName(lang, active) : t.weekly}</h2>
        <span className="note">{t.count(products.length)}</span>
      </div>

      {products.length === 0 ? (
        <p className="empty">
          {t.empty} <Link href={withQuery('/', { aff })}>{t.backToAll}</Link>
        </p>
      ) : (
        <ul className="grid">
          {products.map((p) => {
            const off = discountPercent(p.price, p.base_price);
            const name = productName(lang, p.slug, p.name);
            return (
              <li key={p.id} className={`card${p.in_stock ? '' : ' sold-out'}`}>
                <Link href={withQuery(`/products/${p.slug}`, { aff })}>
                  <div className="card-media">
                    <ProductImage slug={p.slug} name={name} emoji={p.emoji} />
                    {off > 0 && <span className="corner-badge">{lang === 'en' ? `-${off}%` : `%${off}`}</span>}
                    {!p.in_stock && <span className="corner-badge muted">{t.soldOut}</span>}
                  </div>
                  <div className="card-body">
                    <span className="name">
                      <strong>{p.brand}</strong> {name.startsWith(p.brand) ? name.slice(p.brand.length).trim() : name}
                    </span>
                    <Price price={p.price} basePrice={p.base_price} lang={lang} />
                    <span className="tag">{p.in_stock ? t.freeShipping : t.outOfStock}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}