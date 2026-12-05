import Link from 'next/link';
import ProductImage from '@/lib/ProductImage';
import { getLang } from '@/lib/i18n';
import { copy, productName } from '@/lib/i18n-copy';
import { CheckIcon, ReturnIcon } from '@/lib/icons';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { formatUSD, jsonLd, schemaPrice } from '@/lib/format';
import { origin } from '@/lib/origin';

export const dynamic = 'force-dynamic';

// Order confirmation. The Wax extension detects this page (docs/INTERFACES.md §5):
// it reads the schema.org Order JSON-LD below, or the data-wax-* attributes.
export default async function OrderPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const { orderNo } = await params;
  const order = await db().getOrder(orderNo);
  if (!order) notFound();
  const product = await db().getProduct(order.product_slug);

  const productUrl = `${await origin()}/products/${order.product_slug}`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Order',
    orderNumber: order.order_no,
    orderDate: order.created_at,
    orderStatus: order.status === 'returned' ? 'https://schema.org/OrderReturned' : 'https://schema.org/OrderProcessing',
    seller: { '@type': 'Organization', name: 'Wax Demo Store' },
    acceptedOffer: {
      '@type': 'Offer',
      price: schemaPrice(order.price),
      priceCurrency: order.currency,
      itemOffered: { '@type': 'Product', name: order.product_name, url: productUrl },
    },
  };
  const lang = await getLang();
  const t = copy[lang];
  const name = productName(lang, order.product_slug, order.product_name);
  const returned = order.status === 'returned';
  const date = new Date(order.created_at).toLocaleString(t.dateLocale, { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

  return (
    <section
      className="confirmation"
      data-wax-order={order.order_no}
      data-wax-product-url={productUrl}
      data-wax-price-usd-cents={order.price}
      data-wax-currency={order.currency}
      data-wax-ordered-at={order.created_at}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <div className={`confirm-head ${order.status === 'returned' ? 'returned' : 'ok'}`}>
        <span className="confirm-icon" aria-hidden>
          {order.status === 'returned' ? <ReturnIcon size={26} /> : <CheckIcon />}
        </span>
        <div>
          <h1>{returned ? t.orderReturned : t.orderPlaced}</h1>
          <p className="note">
            {returned ? t.orderReturnedNote : t.orderPlacedNote}
          </p>
        </div>
      </div>
      <div className="order-item">
        <ProductImage slug={order.product_slug} name={name} emoji={product?.emoji ?? '📦'} size="small" />
        <div>
          <Link href={`/products/${order.product_slug}`} className="name">
            {name}
          </Link>
          <span className="note">{t.qty}</span>
        </div>
        <span className="price">{formatUSD(order.price, lang)}</span>
      </div>
      <dl>
        <dt>{t.orderNo}</dt>
        <dd className="mono">{order.order_no}</dd>
        <dt>{t.date}</dt>
        <dd>{date}</dd>
        <dt>{t.paid}</dt>
        <dd>{formatUSD(order.price, lang)}</dd>
      </dl>
      <Link href="/" className="button-link">
        {t.continueShopping}
      </Link>
    </section>
  );
}
