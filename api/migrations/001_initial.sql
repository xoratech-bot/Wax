create extension if not exists pgcrypto;
create schema if not exists app;

do $$
begin
  create role wax_api nologin;
exception when duplicate_object then null;
end $$;
do $$
begin
  create role wax_agent nologin;
exception when duplicate_object then null;
end $$;
do $$
begin
  create role wax_readonly nologin;
exception when duplicate_object then null;
end $$;

create function app.current_user_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  wallet_address text unique check (wallet_address is null or wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  created_at timestamptz not null default now()
);

create function app.find_or_create_user(p_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  user_id uuid;
begin
  insert into public.users (email) values (p_email)
  on conflict (email) do update set email = excluded.email
  returning id into user_id;
  return user_id;
end;
$$;
revoke all on function app.find_or_create_user(text) from public;
grant execute on function app.find_or_create_user(text) to wax_api;

create table email_codes (
  id bigint generated always as identity primary key,
  email text not null,
  code_hash bytea not null,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_codes_email_created on email_codes (email, created_at desc);

create table api_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index api_sessions_user on api_sessions (user_id, expires_at desc);

create table session_handoffs (
  id bigint generated always as identity primary key,
  user_id uuid not null references users(id) on delete cascade,
  email text not null,
  code_hash bytea not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index session_handoffs_email_created on session_handoffs (email, created_at desc);

create table api_rate_limits (
  bucket text not null,
  key_hash bytea not null,
  window_start timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (bucket, key_hash)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  product_hash text not null unique check (product_hash ~ '^[0-9a-f]{64}$'),
  store text not null,
  title text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table price_observations (
  id bigint generated always as identity primary key,
  product_id uuid not null references products(id) on delete cascade,
  price bigint not null check (price > 0),
  currency text not null check (currency = 'USD'),
  usd_cents bigint check (usd_cents > 0),
  in_stock boolean,
  seller text,
  source text not null check (source in ('jsonld', 'embedded', 'llm', 'demo')),
  observed_at timestamptz not null default now()
);
create index price_observations_product_time on price_observations (product_id, observed_at desc);

create table fetch_failures (
  id bigint generated always as identity primary key,
  product_id uuid not null references products(id) on delete cascade,
  stage text not null check (stage in ('robots', 'http', 'parse')),
  http_status integer,
  error text,
  observed_at timestamptz not null default now()
);

create table collector_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null,
  finished_at timestamptz,
  total integer not null default 0,
  ok integer not null default 0,
  failed integer not null default 0,
  by_store jsonb not null default '{}'::jsonb
);

create table policy_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  store text not null,
  product_url text not null,
  product_hash text not null check (product_hash ~ '^[0-9a-f]{64}$'),
  order_ref_hash text not null unique check (order_ref_hash ~ '^[0-9a-f]{64}$'),
  claimed_price bigint not null check (claimed_price > 0),
  currency text not null check (currency = 'USD'),
  purchased_at timestamptz not null,
  wallet_address text not null check (wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  reason text check (reason in ('price_mismatch', 'exposure_limit', 'fetch_failed', 'not_a_product_page', 'already_protected', 'internal_error')),
  observed_price bigint check (observed_price > 0),
  policy_id uuid,
  policy_pubkey text,
  tx_signature text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'rejected') = (reason is not null))
);
create index policy_requests_pending on policy_requests (created_at) where status = 'pending';
create index policy_requests_user on policy_requests (user_id, created_at desc);

create table policies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  product_id uuid not null references products(id),
  store text not null,
  order_ref_hash text not null unique check (order_ref_hash ~ '^[0-9a-f]{64}$'),
  purchase_price bigint not null check (purchase_price > 0),
  currency text not null default 'USD' check (currency = 'USD'),
  source_purchase_price bigint check (source_purchase_price > 0),
  source_currency text check (source_currency = 'USD'),
  purchased_at timestamptz not null,
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  cap_cents bigint not null check (cap_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'active', 'paid', 'expired', 'cancelled')),
  policy_pubkey text unique,
  create_tx text,
  created_at timestamptz not null default now(),
  check (expires_at > starts_at)
);
alter table policy_requests
  add constraint policy_requests_policy_id_fkey foreign key (policy_id) references policies(id);
create index policies_user on policies (user_id);
create index policies_active_product on policies (product_id) where status = 'active';

create table attestations (
  id bigint generated always as identity primary key,
  product_id uuid not null references products(id),
  observation_id bigint references price_observations(id),
  price bigint not null check (price > 0),
  observed_at timestamptz not null,
  attestation_pubkey text unique,
  tx_signature text,
  closed_at timestamptz,
  close_tx text,
  created_at timestamptz not null default now(),
  unique (product_id, observed_at)
);

create table claims (
  id bigint generated always as identity primary key,
  policy_id uuid not null unique references policies(id),
  amount_usdc bigint not null check (amount_usdc > 0),
  attestation_a bigint not null references attestations(id),
  attestation_b bigint not null references attestations(id),
  tx_signature text,
  status text not null default 'pending' check (status in ('pending', 'submitted', 'confirmed', 'failed')),
  created_at timestamptz not null default now()
);

create table affiliate_events (
  id bigint generated always as identity primary key,
  order_ref_hash text not null,
  store text not null,
  sale_amount bigint not null check (sale_amount > 0),
  commission bigint not null check (commission > 0),
  currency text not null check (currency = 'USD'),
  status text not null check (status in ('sale_pending', 'confirmed', 'reversed')),
  created_at timestamptz not null default now()
);
create index affiliate_events_order on affiliate_events (order_ref_hash, created_at);

create table contributions (
  id bigint generated always as identity primary key,
  order_ref_hash text not null unique,
  store text not null,
  commission bigint not null check (commission > 0),
  currency text not null check (currency = 'USD'),
  usd_cents bigint not null check (usd_cents > 0),
  amount_usdc bigint not null check (amount_usdc > 0),
  status text not null default 'sending' check (status in ('sending', 'sent')),
  tx_signature text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table waitlist (
  id bigint generated always as identity primary key,
  email text not null unique,
  created_at timestamptz not null default now()
);

create table shadow_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  store text not null,
  product_url text not null,
  title text,
  paid_price bigint not null check (paid_price > 0),
  page_price bigint check (page_price > 0),
  currency text not null check (currency = 'USD'),
  category text,
  seller text,
  purchased_on date not null,
  created_at timestamptz not null default now()
);

create table demo_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null,
  price bigint not null check (price > 0),
  base_price bigint not null check (base_price > 0),
  currency text not null default 'USD' check (currency = 'USD'),
  in_stock boolean not null default true,
  sort integer not null default 0,
  updated_at timestamptz not null default now()
);

create table demo_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  product_id uuid not null references demo_products(id),
  product_slug text not null,
  product_name text not null,
  price bigint not null check (price > 0),
  currency text not null default 'USD' check (currency = 'USD'),
  affiliate text,
  status text not null check (status in ('placed', 'shipped', 'delivered', 'cancelled')),
  created_at timestamptz not null default now()
);

alter table users enable row level security;
alter table products enable row level security;
alter table price_observations enable row level security;
alter table fetch_failures enable row level security;
alter table collector_runs enable row level security;
alter table policy_requests enable row level security;
alter table policies enable row level security;
alter table attestations enable row level security;
alter table claims enable row level security;
alter table affiliate_events enable row level security;
alter table contributions enable row level security;
alter table waitlist enable row level security;
alter table shadow_purchases enable row level security;
alter table demo_products enable row level security;
alter table demo_orders enable row level security;

create policy users_select_own on users for select to wax_api, wax_readonly using (id = app.current_user_id());
create policy users_update_own on users for update to wax_api using (id = app.current_user_id()) with check (id = app.current_user_id());

create policy products_public_read on products for select to wax_api, wax_readonly using (true);
create policy observations_public_read on price_observations for select to wax_api, wax_readonly using (true);
create policy attestations_public_read on attestations for select to wax_api, wax_readonly using (true);

create policy requests_own_read on policy_requests for select to wax_api, wax_readonly using (user_id = app.current_user_id());
create policy requests_own_insert on policy_requests for insert to wax_api with check (user_id = app.current_user_id());
create policy policies_own_read on policies for select to wax_api, wax_readonly using (user_id = app.current_user_id());
create policy claims_own_read on claims for select to wax_api, wax_readonly
  using (exists (select 1 from policies p where p.id = claims.policy_id and p.user_id = app.current_user_id()));
create policy shadow_own_read on shadow_purchases for select to wax_api, wax_readonly using (user_id = app.current_user_id());
create policy shadow_own_insert on shadow_purchases for insert to wax_api with check (user_id = app.current_user_id());
create policy waitlist_api_insert on waitlist for insert to wax_api with check (true);
create policy demo_api_all on demo_products for all to wax_api using (true) with check (true);
create policy demo_orders_api_all on demo_orders for all to wax_api using (true) with check (true);

create policy agent_all_users on users for all to wax_agent using (true) with check (true);
create policy agent_all_products on products for all to wax_agent using (true) with check (true);
create policy agent_all_observations on price_observations for all to wax_agent using (true) with check (true);
create policy agent_all_failures on fetch_failures for all to wax_agent using (true) with check (true);
create policy agent_all_runs on collector_runs for all to wax_agent using (true) with check (true);
create policy agent_all_requests on policy_requests for all to wax_agent using (true) with check (true);
create policy agent_all_policies on policies for all to wax_agent using (true) with check (true);
create policy agent_all_attestations on attestations for all to wax_agent using (true) with check (true);
create policy agent_all_claims on claims for all to wax_agent using (true) with check (true);
create policy agent_all_affiliate_events on affiliate_events for all to wax_agent using (true) with check (true);
create policy agent_all_contributions on contributions for all to wax_agent using (true) with check (true);

grant usage on schema app to wax_api, wax_agent, wax_readonly;
grant execute on function app.current_user_id() to wax_api, wax_agent, wax_readonly;
grant select, update on users to wax_api;
grant insert, select, update on email_codes, api_sessions, session_handoffs, api_rate_limits, policy_requests, shadow_purchases, waitlist, demo_products, demo_orders to wax_api;
grant select on products, price_observations, attestations, policies, claims to wax_api, wax_readonly;
grant select, insert, update on products, price_observations, fetch_failures, collector_runs, policy_requests, policies, attestations, claims, affiliate_events, contributions, users to wax_agent;
grant delete on contributions to wax_agent;
grant usage, select on all sequences in schema public to wax_api, wax_agent;
grant select on products, price_observations, attestations to wax_readonly;
