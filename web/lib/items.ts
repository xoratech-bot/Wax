import { apiRequest } from "./api.ts";
import { Connection, PublicKey } from "@solana/web3.js";
import { decodePolicy } from "./pool.ts";
import {
  findDrop,
  findPayout,
  type ChainPolicy,
  type ClaimRow,
  type OpenAttestation,
  type Payout,
} from "./progress.ts";
import { PROGRAM_ID, RPC_URL } from "./solana.ts";

export { itemName, lowestPrice } from "./item-display.ts";

export type PricePoint = { price: number; at: string };

/** One purchase on the dashboard: a policy request, and its policy once the agent accepts it. */
export type Item = {
  key: string;
  title: string;
  url: string;
  store: string;
  purchasePrice: number;
  purchasedAt: string;
  status: "pending" | "rejected" | "active" | "paid" | "expired" | "cancelled";
  reason: string | null;
  productId: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  capUsdc: number | null;
  policyPubkey: string | null;
  createTx: string | null;
  prices: PricePoint[];
  lowestSeen: number | null;
  drop: ReturnType<typeof findDrop>;
  payout: Payout | null;
};

type DashboardPayload = {
  requests: Array<{
    id: string;
    store: string;
    product_url: string;
    product_hash: string;
    order_ref_hash: string;
    claimed_price: number | string;
    purchased_at: string;
    status: string;
    reason: string | null;
  }>;
  policies: Array<{
    id: string;
    product_id: string;
    store: string;
    order_ref_hash: string;
    purchase_price: number | string;
    purchased_at: string;
    starts_at: string;
    expires_at: string;
    cap_cents: number | string;
    status: Item["status"];
    policy_pubkey: string | null;
    create_tx: string | null;
    url: string;
    title: string | null;
    product_hash: string;
  }>;
  products: Array<{ id: string; url: string; title: string | null; product_hash: string }>;
  observations: Array<{ product_id: string; usd_cents: number | string; observed_at: string }>;
  lowest: Array<{ key: string; price: number | string | null }>;
  claims: Array<{
    policy_id: string;
    amount_usdc: number | string;
    tx_signature: string | null;
    status: string;
    created_at: string;
  }>;
  attestations: Array<{ product_id: string; price: number | string; observed_at: string }>;
};

/** Loads the signed-in user's purchases and price history from the Wax API. */
export async function loadItems(): Promise<Item[]> {
  const data = await apiRequest<DashboardPayload>("/v1/dashboard/items");
  const policyByOrder = new Map(data.policies.map((policy) => [policy.order_ref_hash, policy]));
  const productByHash = new Map(data.products.map((product) => [product.product_hash, product]));
  const items: Item[] = [];

  for (const request of data.requests) {
    if (policyByOrder.has(request.order_ref_hash)) continue;
    const product = productByHash.get(request.product_hash);
    items.push({
      key: request.id,
      title: product?.title ?? "",
      url: request.product_url,
      store: request.store,
      purchasePrice: Number(request.claimed_price),
      purchasedAt: request.purchased_at,
      status: request.status === "rejected" ? "rejected" : "pending",
      reason: request.reason,
      productId: product?.id ?? null,
      startsAt: null,
      expiresAt: null,
      capUsdc: null,
      policyPubkey: null,
      createTx: null,
      prices: [],
      lowestSeen: null,
      drop: null,
      payout: null,
    });
  }

  for (const policy of data.policies) {
    items.push({
      key: policy.id,
      title: policy.title ?? "",
      url: policy.url,
      store: policy.store,
      purchasePrice: Number(policy.purchase_price),
      purchasedAt: policy.purchased_at,
      status: policy.status,
      reason: null,
      productId: policy.product_id,
      startsAt: policy.starts_at,
      expiresAt: policy.expires_at,
      capUsdc: Number(policy.cap_cents) * 10_000,
      policyPubkey: policy.policy_pubkey,
      createTx: policy.create_tx,
      prices: [],
      lowestSeen: null,
      drop: null,
      payout: null,
    });
  }

  const productById = new Map(data.products.map((product) => [product.id, product]));
  const observationsByProduct = new Map<string, PricePoint[]>();
  for (const observation of data.observations) {
    const history = observationsByProduct.get(observation.product_id) ?? [];
    history.push({ price: Number(observation.usd_cents), at: observation.observed_at });
    observationsByProduct.set(observation.product_id, history);
  }
  for (const history of observationsByProduct.values()) {
    history.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }
  const lowestByKey = new Map(data.lowest.map((entry) => [entry.key, entry.price === null ? null : Number(entry.price)]));
  const claimsByPolicy = new Map<string, ClaimRow>(
    data.claims.map((claim) => [
      claim.policy_id,
      {
        policyId: claim.policy_id,
        amountUsdc: Number(claim.amount_usdc),
        tx: claim.tx_signature,
        status: claim.status,
        createdAt: claim.created_at,
      },
    ]),
  );
  const attestations: OpenAttestation[] = data.attestations.map((attestation) => ({
    productId: attestation.product_id,
    price: Number(attestation.price),
    observedAt: attestation.observed_at,
  }));
  const chainPolicies = await readPolicies(
    items.filter((item) => item.policyPubkey).map((item) => item.policyPubkey!),
  );

  for (const item of items) {
    if (item.productId) {
      const history = observationsByProduct.get(item.productId) ?? [];
      const firstAfterPurchase = history.findIndex((point) => Date.parse(point.at) >= Date.parse(item.purchasedAt));
      const start = firstAfterPurchase === -1 ? Math.max(history.length - 1, 0) : Math.max(firstAfterPurchase - 1, 0);
      item.prices = history.slice(start);
    }
    item.lowestSeen = lowestByKey.get(item.key) ?? null;
    const chain = item.policyPubkey ? chainPolicies.get(item.policyPubkey) : undefined;
    item.payout = findPayout(claimsByPolicy.get(item.key), chain);
    if (chain?.status === "paid") item.status = "paid";
    item.drop = findDrop(item, attestations, chain?.gapSecs ?? null);
    if (!item.title && item.productId) item.title = productById.get(item.productId)?.title ?? "";
  }

  return items.sort((a, b) => Date.parse(b.purchasedAt) - Date.parse(a.purchasedAt));
}

/** The policy accounts on devnet: each one's gap, status and payout. */
async function readPolicies(pubkeys: string[]): Promise<Map<string, ChainPolicy>> {
  const out = new Map<string, ChainPolicy>();
  if (pubkeys.length === 0 || !PROGRAM_ID) return out;
  try {
    const keys = pubkeys.map((key) => new PublicKey(key));
    const infos = await new Connection(RPC_URL, "confirmed").getMultipleAccountsInfo(keys);
    infos.forEach((info, index) => {
      if (!info || !info.owner.equals(PROGRAM_ID!)) return;
      const policy = decodePolicy(keys[index], info.data);
      if (policy) out.set(pubkeys[index], { gapSecs: policy.gapSecs, status: policy.status, payoutUsdc: policy.payoutUsdc });
    });
  } catch (error) {
    console.warn("policy accounts", error);
  }
  return out;
}
