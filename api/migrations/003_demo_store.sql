alter table demo_products
  add column brand text not null default 'Wax',
  add column category text not null default 'General',
  add column emoji text not null default '🛍️';

update demo_orders
   set status = case when status in ('returned', 'cancelled') then 'returned' else 'placed' end;

alter table demo_orders drop constraint demo_orders_status_check;
alter table demo_orders
  add constraint demo_orders_status_check check (status in ('placed', 'returned'));

insert into demo_products
  (slug, name, description, brand, category, emoji, price, base_price, currency, in_stock, sort)
values
  ('aurora-anc-headphones', 'Aurora ANC Wireless Headphones', 'Active noise cancelling, 40-hour battery, fast charging, and a foldable design.', 'Aurora', 'Audio', '🎧', 2400, 2400, 'USD', true, 0),
  ('pulse-2-smartwatch', 'Pulse 2 Smartwatch 44 mm', 'AMOLED display, heart-rate and sleep tracking, 7-day battery, and 5 ATM water resistance.', 'Pulse', 'Wearables', '⌚', 3499, 3499, 'USD', true, 1),
  ('wave-mini-speaker', 'Wave Mini Portable Bluetooth Speaker', '360-degree sound, IPX7 waterproofing, and 12 hours of playback.', 'Wave', 'Audio', '🔊', 1299, 1299, 'USD', true, 2),
  ('volt-20000-power-bank', 'Volt 20,000 mAh Fast-Charging Power Bank', '65 W USB-C PD, three-device charging, and a digital display.', 'Volt', 'Accessories', '🔋', 899, 899, 'USD', true, 3),
  ('k87-mechanical-keyboard', 'K87 RGB Mechanical Keyboard', 'Hot-swappable switches, RGB lighting, an aluminium case, and USB-C.', 'Keyon', 'Computers', '⌨️', 1749, 1749, 'USD', true, 4),
  ('r5-robot-vacuum', 'R5 Laser-Navigation Robot Vacuum', 'LiDAR mapping, 4,000 Pa suction, mop mode, and app control.', 'Robix', 'Home', '🤖', 8999, 8999, 'USD', true, 5)
on conflict (slug) do nothing;

create policy demo_api_affiliate_events on affiliate_events
  for all to wax_api using (store = 'demo') with check (store = 'demo');
grant select, insert on affiliate_events to wax_api;
