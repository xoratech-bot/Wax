// Product photos live in public/products/{slug}.jpg (AI-generated, fictional products).
// A product without a photo falls back to its emoji.
const WITH_PHOTO = new Set([
  'aurora-anc-headphones',
  'pulse-2-smartwatch',
  'wave-mini-speaker',
  'volt-20000-power-bank',
  'k87-mechanical-keyboard',
  'r5-robot-vacuum',
]);

export function productImagePath(slug: string): string | null {
  return WITH_PHOTO.has(slug) ? `/products/${slug}.jpg` : null;
}

export default function ProductImage({ slug, name, emoji, size }: { slug: string; name: string; emoji: string; size?: 'big' | 'small' }) {
  const src = productImagePath(slug);
  const cls = `thumb${size ? ` ${size}` : ''}${src ? ' photo' : ''}`;
  if (!src) {
    return (
      <span className={cls} aria-hidden>
        {emoji}
      </span>
    );
  }
  return (
    <span className={cls}>
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized static files, no optimizer needed */}
      <img src={src} alt={name} loading={size === 'big' ? 'eager' : 'lazy'} width={800} height={800} />
    </span>
  );
}
