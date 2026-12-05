// Product and order prices are integer USD cents.

export type Product = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  emoji: string;
  description: string;
  price: number; // current price, USD cents
  base_price: number; // starting price, USD cents
  currency: 'USD';
  in_stock: boolean;
  sort: number;
  updated_at: string;
};

export type OrderStatus = 'placed' | 'returned';

export type Order = {
  id: string;
  order_no: string;
  product_id: string;
  product_slug: string;
  product_name: string;
  price: number; // USD cents, the product's price at checkout
  currency: 'USD';
  affiliate: string | null; // "wax" when the buyer came through ?aff=wax
  status: OrderStatus;
  created_at: string;
};

export type CommissionStatus = 'sale_pending' | 'confirmed' | 'reversed';

/** One status change reported by the mock affiliate network. */
export type AffiliateEvent = {
  order_ref_hash: string; // sha256("demo:" + order no)
  store: 'demo';
  sale_amount: number; // USD cents
  commission: number; // USD cents
  currency: 'USD';
  status: CommissionStatus;
  created_at: string;
};
