# Wax API / API Wax

## English

This is the plain-PostgreSQL API for Wax. It implements email-code sign-in, revocable bearer sessions, one-time session handoff codes, wallet access, policy requests, dashboard purchase history, user-scoped claims and purchase reports, public product reads, a rate-limited waitlist, and demo-store catalog, orders, admin pricing, and affiliate events. All product prices are integer USD cents. The extension and web clients use the API; the agent connects to PostgreSQL directly with the `wax_agent` role. Deployment still requires a complete operational review.

### Setup

Use PostgreSQL 16 or newer. Apply migrations as a database owner, then create separate login roles and grant each its non-login capability role:

```sql
\i api/migrations/001_initial.sql
\i api/migrations/002_agent_shadow_access.sql
\i api/migrations/003_demo_store.sql
\i api/migrations/004_session_isolation.sql
CREATE ROLE wax_api_login LOGIN PASSWORD 'set-out-of-band';
GRANT wax_api TO wax_api_login;
CREATE ROLE wax_agent_login LOGIN PASSWORD 'set-out-of-band';
GRANT wax_agent TO wax_agent_login;
CREATE ROLE wax_readonly_login LOGIN PASSWORD 'set-out-of-band';
GRANT wax_readonly TO wax_readonly_login;
```

Set `DATABASE_URL` to the `wax_api_login` connection, copy `.env.example`, and provide SMTP credentials and a random `AUTH_TOKEN_PEPPER` of at least 32 characters. Keep `.env` and all credentials out of source control. Configure `CORS_ORIGINS` with exact trusted origins; do not use `*`.

```bash
npm install
npm run typecheck
npm test
npm run test:db
npm start
```

`npm run test:db` launches an isolated PostgreSQL 16 instance, creates and drops a temporary database and login role, applies all API migrations, then exercises role grants, row-level isolation, auth, policy-request validation and rate limits, waitlist, demo checkout, admin pricing, and affiliate routes over HTTP. It requires no database server or manual database setup.

The API defines PostgreSQL RLS using transaction-local `app.user_id`. Authenticated user queries run inside a transaction after the API validates the opaque session token. Agent jobs use a separate database role. Codes and session tokens are stored as keyed hashes, not plaintext. Email codes expire in 10 minutes, allow at most five attempts, and code creation/verification, policy requests, and waitlist submissions are rate-limited in PostgreSQL.

### Routes currently implemented

- `POST /v1/auth/code`, `POST /v1/auth/session`, `DELETE /v1/auth/session`
- `POST /v1/session-handoff`, `POST /v1/session-handoff/verify`
- `GET /v1/me`, `GET /v1/me/wallet`, `PATCH /v1/me/wallet`
- `POST /v1/policy-requests`, `GET /v1/policy-requests`, `GET /v1/policy-requests/:id`
- `GET /v1/dashboard/items`
- `GET /v1/claims`
- `POST /v1/shadow-purchases`
- `GET /v1/products`
- `GET /v1/demo/products`, `GET /v1/demo/products/:slug`
- `POST /v1/demo/orders`, `GET /v1/demo/orders/:orderNo`
- `GET /v1/demo/admin/orders`
- `PATCH /v1/demo/admin/products/:id`, `POST /v1/demo/admin/reset`
- `PATCH /v1/demo/admin/orders/:orderNo`
- `GET /v1/demo/admin/affiliate-events`, `POST /v1/demo/admin/affiliate-events`
- `POST /v1/waitlist`
- `GET /health`

The migrations and routes require additional integration tests, client migration, operational hardening, and a complete audit before deployment.

## Français

Il s'agit de l'API PostgreSQL de Wax. Elle gère la connexion par code e-mail, les sessions Bearer révocables, les codes de transfert à usage unique, le portefeuille, les demandes de protection, l'historique du tableau de bord, les versements et achats limités à l'utilisateur, la lecture publique des produits et des taux, une liste d'attente limitée en débit, ainsi que le catalogue, les commandes, les prix administrés et les commissions de la boutique démo. L'extension et les clients web utilisent l'API ; l'agent se connecte directement à PostgreSQL avec le rôle `wax_agent`. Le déploiement nécessite encore une revue opérationnelle complète.

### Configuration

Utilisez PostgreSQL 16 ou une version ultérieure. Appliquez les migrations en tant que propriétaire de la base, puis créez des rôles de connexion distincts et associez à chacun son rôle de capacité sans connexion :

```sql
\i api/migrations/001_initial.sql
\i api/migrations/002_agent_shadow_access.sql
\i api/migrations/003_demo_store.sql
\i api/migrations/004_session_isolation.sql
CREATE ROLE wax_api_login LOGIN PASSWORD 'à-définir-hors-du-dépôt';
GRANT wax_api TO wax_api_login;
CREATE ROLE wax_agent_login LOGIN PASSWORD 'à-définir-hors-du-dépôt';
GRANT wax_agent TO wax_agent_login;
CREATE ROLE wax_readonly_login LOGIN PASSWORD 'à-définir-hors-du-dépôt';
GRANT wax_readonly TO wax_readonly_login;
```

Configurez `DATABASE_URL` pour le rôle `wax_api_login`, copiez `.env.example`, puis fournissez les identifiants SMTP et un `AUTH_TOKEN_PEPPER` aléatoire d'au moins 32 caractères. Ne versionnez jamais `.env` ni des identifiants. Configurez `CORS_ORIGINS` avec les origines exactes autorisées ; n'utilisez pas `*`.

```bash
npm install
npm run typecheck
npm test
npm run test:db
npm start
```

`npm run test:db` démarre une instance PostgreSQL 16 isolée, crée puis supprime une base temporaire et un rôle de connexion, applique toutes les migrations et vérifie les droits des rôles, l'isolation RLS, l'authentification, la validation et les limites des demandes de protection, la liste d'attente ainsi que les routes de la boutique démo. Aucun serveur ni paramétrage manuel de base de données n'est requis.

L'API applique la sécurité PostgreSQL RLS à l'aide de `app.user_id`, défini localement à la transaction. Les requêtes d'un utilisateur authentifié s'exécutent dans une transaction après validation du jeton de session opaque par l'API. Les traitements de l'agent utilisent un rôle distinct. Les codes et jetons de session sont stockés sous forme de hachages avec clé, jamais en clair. Les codes expirent après 10 minutes, autorisent au plus cinq tentatives et la création/vérification de codes, les demandes de police et la liste d'attente sont limitées en débit dans PostgreSQL.

### Routes actuellement implémentées

- `POST /v1/auth/code`, `POST /v1/auth/session`, `DELETE /v1/auth/session`
- `POST /v1/session-handoff`, `POST /v1/session-handoff/verify`
- `GET /v1/me`, `GET /v1/me/wallet`, `PATCH /v1/me/wallet`
- `POST /v1/policy-requests`, `GET /v1/policy-requests`, `GET /v1/policy-requests/:id`
- `GET /v1/dashboard/items`
- `GET /v1/claims`
- `POST /v1/shadow-purchases`
- `GET /v1/products`
- `GET /v1/demo/products`, `GET /v1/demo/products/:slug`
- `POST /v1/demo/orders`, `GET /v1/demo/orders/:orderNo`
- `GET /v1/demo/admin/orders`
- `PATCH /v1/demo/admin/products/:id`, `POST /v1/demo/admin/reset`
- `PATCH /v1/demo/admin/orders/:orderNo`
- `GET /v1/demo/admin/affiliate-events`, `POST /v1/demo/admin/affiliate-events`
- `POST /v1/waitlist`
- `GET /health`

Les migrations et routes nécessitent encore des tests d'intégration supplémentaires, la migration des clients, le renforcement opérationnel et un audit complet avant tout déploiement.
