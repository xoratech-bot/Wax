import { adminConfigured, isAdmin } from '@/lib/auth';
import { returnWindowSecs, syncOrders } from '@/lib/affiliate';
import { db, storageKind } from '@/lib/db';
import { getLang } from '@/lib/i18n';
import { copy } from '@/lib/i18n-copy';
import AdminPanel from './AdminPanel';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Demo Store', robots: { index: false } };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const lang = await getLang();
  const t = copy[lang];
  if (!adminConfigured()) {
    return (
      <section className="panel">
        <h1>{t.adminTitle}</h1>
        <p>{t.adminNotConfigured}</p>
      </section>
    );
  }

  if (!(await isAdmin())) {
    const failed = (await searchParams).error === '1';
    return (
      <section className="panel narrow">
        <h1>{t.adminSignIn}</h1>
        <form action="/api/admin/login" method="post" className="login">
          <label>
            {t.password}
            <input type="password" name="password" autoComplete="current-password" required autoFocus />
          </label>
          {failed && <p className="error">{t.wrongPassword}</p>}
          <button type="submit">{t.signIn}</button>
        </form>
      </section>
    );
  }

  const [products, orders] = await Promise.all([db().listProducts(), db().listOrders(20)]);
  // Opening the admin also lets the mock network confirm commissions whose return window has passed.
  const commissions = Object.fromEntries(await syncOrders(orders));
  return (
    <AdminPanel
      initialProducts={products}
      initialOrders={orders.map((o) => ({ ...o, commission: commissions[o.order_no] ?? null }))}
      storage={storageKind()}
      returnWindowSecs={returnWindowSecs()}
      lang={lang}
    />
  );
}
