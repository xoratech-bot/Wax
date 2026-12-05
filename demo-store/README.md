# Wax demo store

## English

A fictional storefront with six products, demo checkout, order confirmations, and a private admin price slider. It never accepts real payment details or ships products. Prices are stored as integer USD cents in PostgreSQL through the Wax API.

### Run

Start the Wax API and PostgreSQL first, apply `api/migrations/001_initial.sql`, `002_agent_shadow_access.sql`, and `003_demo_store.sql`, then configure:

```bash
cp .env.example .env.local
```

Set `ADMIN_PASSWORD`, `WAX_API_URL`, and `DEMO_STORE_API_TOKEN`. The API and store must use the same private token; never expose or commit it. Then run:

```bash
npm install
npm run dev
```

### Pages

| Path | Description |
|---|---|
| `/` | Product catalog. `?aff=wax` sets a 30-day attribution cookie. |
| `/products/<slug>` | Product details and schema.org JSON-LD, read by the agent. |
| `/orders/<order_no>` | Confirmation and `data-wax-*` metadata read by the extension. |
| `/admin` | Price controls, recent orders, returns, and affiliate commissions. |

The interface is available in French and English. The order and product pages expose integer USD cents and `USD` currency metadata. Checkout always uses the current product price read by the API, never a price submitted by the browser.

### Demo affiliate network

Orders attributed through `?aff=wax` generate a 4% pending commission. Returns reverse pending commissions; after the configurable return window (`AFFILIATE_RETURN_WINDOW_SECS`, default 120 seconds), commissions are confirmed. Every change is appended to PostgreSQL `affiliate_events` through the authenticated demo admin API.

### Deploy

Deploy with `demo-store` as the application root. Configure `ADMIN_PASSWORD`, `WAX_API_URL`, and `DEMO_STORE_API_TOKEN` as server-only variables. Apply database migrations to the same PostgreSQL database used by the API. Set `DEMO_STORE_HOST` in `agent/.env`.

Product images are fictional illustrations in `public/products/`; products without an image use their emoji.

## Français

Boutique fictive proposant six produits, un paiement de démonstration, des confirmations de commande et un curseur de prix réservé à l’administration. Aucun paiement réel n’est accepté et aucun produit n’est expédié. Les prix sont stockés en centimes USD dans PostgreSQL via l’API Wax.

### Lancement

Démarrez d’abord l’API Wax et PostgreSQL, puis appliquez `api/migrations/001_initial.sql`, `002_agent_shadow_access.sql` et `003_demo_store.sql`. Configurez ensuite :

```bash
cp .env.example .env.local
```

Définissez `ADMIN_PASSWORD`, `WAX_API_URL` et `DEMO_STORE_API_TOKEN`. L’API et la boutique doivent partager ce jeton privé : ne l’exposez jamais et ne le versionnez pas. Lancez ensuite :

```bash
npm install
npm run dev
```

### Pages

| Chemin | Description |
|---|---|
| `/` | Catalogue. `?aff=wax` enregistre l’attribution pendant 30 jours. |
| `/products/<slug>` | Fiche produit et données JSON-LD lues par l’agent. |
| `/orders/<order_no>` | Confirmation et métadonnées `data-wax-*` lues par l’extension. |
| `/admin` | Gestion des prix, commandes récentes, retours et commissions. |

L’interface est disponible en français et en anglais. Les pages produit et commande exposent les prix en centimes USD et la devise `USD`. Le paiement utilise toujours le prix courant du produit lu par l’API, jamais celui envoyé par le navigateur.

### Réseau d’affiliation de démonstration

Les commandes attribuées via `?aff=wax` génèrent une commission en attente de 4 %. Les retours annulent les commissions en attente ; après le délai configurable (`AFFILIATE_RETURN_WINDOW_SECS`, 120 secondes par défaut), elles sont confirmées. Chaque changement est ajouté à `affiliate_events` dans PostgreSQL via l’API d’administration protégée.

### Déploiement

Déployez avec `demo-store` comme racine de l’application. Configurez `ADMIN_PASSWORD`, `WAX_API_URL` et `DEMO_STORE_API_TOKEN` comme variables réservées au serveur. Appliquez les migrations à la même base PostgreSQL que l’API et définissez `DEMO_STORE_HOST` dans `agent/.env`.

Les images de `public/products/` sont des illustrations fictives ; les produits sans image utilisent leur emoji.
