import { discountPercent, formatUSD } from './format';
import { copy, type Lang } from './i18n-copy';

/** Current price; when the admin slider has lowered it, the old price struck through and a badge. */
export default function Price({ price, basePrice, lang, big = false }: { price: number; basePrice: number; lang: Lang; big?: boolean }) {
  const off = discountPercent(price, basePrice);
  return (
    <span className={`price-block${big ? ' big' : ''}`}>
      {off > 0 && (
        <span className="old-price">
          <s>{formatUSD(basePrice, lang)}</s>
          <span className="badge">{copy[lang].off(off)}</span>
        </span>
      )}
      <span className={`price${big ? ' big' : ''}${off > 0 ? ' dropped' : ''}`}>{formatUSD(price, lang)}</span>
    </span>
  );
}
