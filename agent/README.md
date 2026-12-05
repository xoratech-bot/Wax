# Wax price agent / Agent de prix Wax

## English

The agent collects prices from the Wax demo shop, checks purchase requests, watches active
policies, records signed attestations, and submits eligible claims on Solana. All prices are
integer USD cents; one cent equals 10,000 micro-USDC.

### Run

```bash
npm install
npm test
npm run typecheck
npm run collect:dry
npm run policy-worker -- --once
```

`collect:dry` writes local JSONL and does not require database credentials. Live collection,
reports, and the policy worker connect directly to PostgreSQL using `DATABASE_URL`. Apply the API
migrations first and use a PostgreSQL login that is a member of `wax_agent`. Never use the API
login or a database superuser for the agent.

### Components

- `src/collect.ts` reads the demo-shop product list and stores integer USD-cent observations.
- `src/price.ts` parses USD prices into integer cents.
- `src/policy.ts` checks the claimed price against the observed USD price and creates the policy.
- `src/drops.ts` and `src/watch.ts` compare and attest USD-cent prices, then claim eligible payouts.
- `src/contribute.ts` contributes confirmed commissions using the fixed cents-to-micro-USDC ratio.
- `src/chain.ts` is the Anchor client for `program/idl/wax.json`.

## Français

L'agent collecte les prix de la boutique démo Wax, vérifie les demandes de protection, surveille les
polices actives, enregistre les attestations signées et soumet les demandes de versement admissibles
sur Solana. Tous les prix sont des entiers en cents USD ; un cent équivaut à 10 000 micro-USDC.

### Exécution

```bash
npm install
npm test
npm run typecheck
npm run collect:dry
npm run policy-worker -- --once
```

`collect:dry` écrit un fichier JSONL local sans identifiants de base de données. La collecte réelle,
les rapports et le worker de polices se connectent directement à PostgreSQL avec `DATABASE_URL`.
Appliquez d'abord les migrations de l'API et utilisez un compte PostgreSQL membre du rôle
`wax_agent`. N'utilisez jamais le compte de l'API ni un superutilisateur pour l'agent.

### Composants

- `src/collect.ts` lit la liste des produits démo et enregistre les observations en cents USD.
- `src/price.ts` analyse les prix USD en cents entiers.
- `src/policy.ts` compare le prix déclaré au prix USD observé et crée la police.
- `src/drops.ts` et `src/watch.ts` comparent et attestent les prix, puis réclament les versements admissibles.
- `src/contribute.ts` contribue les commissions confirmées selon le ratio fixe cents/micro-USDC.
- `src/chain.ts` est le client Anchor de `program/idl/wax.json`.
