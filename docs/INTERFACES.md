# Wax interfaces and system contract / Interfaces et contrat système Wax

## English

Wax protects purchases from price drops. Product prices and policy values are integer USD cents; on-chain payouts are integer micro-USDC. Anchor validator tests remain **UNVERIFIED** until CI passes.

### 1. Money

- Store prices, purchase prices, observations, caps, commissions, and API amounts are positive integer USD cents.
- Currency is USD only. No exchange-rate conversion or foreign-currency price history is used.
- One USD cent converts to 10,000 micro-USDC using the fixed 1:1 USD/USDC peg.
- PostgreSQL stores money in integer columns; Solana uses integer token units.

### 2. Product data

- The agent uses the generic store-adapter interface and the demo-store adapter only.
- Canonical product URLs are normalized and hashed before they are stored or used for idempotency.
- Product and order data are read only from the demo store; no unrelated personal data is collected.

### 3. Solana program

- Program name: `wax`; Anchor 0.31.1.
- The program is deployed on Solana Devnet at `Hqz7VhfujcK97uDEcspPab7TDUXMYLmsv68PLwkRTauu`; the browser RPC must target Devnet.
- Pool balances, exposure, claims, and transfers use integer micro-USDC.
- Policy prices and caps are integer USD cents. Payouts use the USD-cent difference, capped by the policy, converted at 10,000 micro-USDC per cent.
- Policies require two qualifying lower-price attestations separated by the configured gap and inside the policy window.

### 4. Price observations and protection

- The agent collects USD prices from the demo store and writes observations through PostgreSQL.
- A policy request is accepted only when its integer USD-cent purchase price is within 2% of the latest recorded page price.
- Duplicate order references are rejected atomically; the API limits policy requests per user and per IP.
- The agent signs policy creation and price attestations. Temporary network or database errors must remain visible and retryable.

### 5. PostgreSQL and API

- The API and agent use separate PostgreSQL roles, `wax_api` and `wax_agent`; `wax_readonly` is read-only.
- User-scoped records use row-level security with transaction-local `app.user_id`.
- The API provides email-code authentication, revocable sessions, one-time handoff codes, wallet updates, policy requests, dashboard data, demo-store checkout, affiliate events, and the waitlist.
- Public catalog routes return only explicit public fields. Email codes and session tokens are stored as keyed hashes.
- Run `npm run test:db` from the repository root for the real PostgreSQL 16 integration suite. It starts an isolated server and needs no external database.

### 6. Extension and demo store

- The extension reads USD prices and orders only from the Wax demo store.
- The user chooses whether to submit an order or report a demo-store product; no data is sent before that action.
- The demo store and extension support English and French. Keep existing routes and behavior unchanged unless a migration requires otherwise.

### 7. Web boundary and language

- User-visible web and demo-store copy is English or French; English is the default.
- Keep the existing web routes and interface behavior. Visual redesign is outside this migration.

### 8. Deployment configuration

- Configure `NEXT_PUBLIC_PROGRAM_ID=Hqz7VhfujcK97uDEcspPab7TDUXMYLmsv68PLwkRTauu` and the Devnet RPC for the current deployment.
- Configure RPC and production API origins separately; never put private keys, passwords, or bearer tokens in browser variables.
- Deployment addresses and credentials must be provisioned out of band and must not be copied from previous environments.

### 9. Database roles

- Apply `api/migrations/001_initial.sql` through `004_session_isolation.sql` as a database owner.
- `wax_api` cannot write price observations or attestations. `wax_agent` cannot read login codes or sessions. `wax_readonly` cannot write.
- The API scopes policies, policy requests, wallets, and sessions by the authenticated user at the database layer.

### 10. Product-page reporting

- The extension supports product reporting only on the demo store.
- Reported amounts are validated as integer USD cents before storage. The optional page price is also USD cents.
- Unsupported stores, currencies, and malformed prices are rejected.

### 11. Pool display

- The web client reads the current pool and displays reserves and exposure in USDC.
- User-facing price examples and payout estimates use USD cents and the fixed micro-USDC conversion.

### 12. Contributions

- Affiliate events and contributions are recorded in USD cents and converted to micro-USDC with the fixed ratio.
- Order hashes and idempotent database constraints prevent duplicate contributions.

### 13. Wallet options

- A shopper can use a supported Solana wallet or the existing hosted-wallet flow.
- Wallet addresses are user-scoped. A payout uses the wallet snapshot saved with the policy.

### 14. Voice support

- The voice client receives only the signed-in shopper's purchase status from the browser.
- It must never expose an email, order reference, wallet address, access token, or transaction signature to the voice provider.
- Responses support English and French and must be based on the current purchase data.

## Français

Wax protège les achats contre les baisses de prix. Les prix et valeurs des polices sont en cents USD entiers ; les versements sur la chaîne sont en micro-USDC entiers. Les tests Anchor avec validateur restent **NON VÉRIFIÉS** jusqu'à la réussite de la CI.

### 1. Montants

- Les prix, achats, observations, plafonds, commissions et montants API sont des cents USD entiers positifs.
- Seule la devise USD est prise en charge. Aucun taux de change ni historique de prix en devise étrangère n'est utilisé.
- Un cent USD équivaut à 10 000 micro-USDC selon la parité fixe 1:1 USD/USDC.
- PostgreSQL stocke les montants dans des colonnes entières ; Solana utilise des unités entières du jeton.

### 2. Données produit

- L'agent utilise l'interface générique d'adaptateur de boutique et uniquement l'adaptateur de la boutique démo.
- Les URL canoniques sont normalisées et hachées avant stockage ou utilisation pour l'idempotence.
- Les données de produits et de commandes proviennent uniquement de la boutique démo ; aucune donnée personnelle sans rapport n'est collectée.

### 3. Programme Solana

- Nom du programme : `wax` ; Anchor 0.31.1.
- Le programme est déployé sur Solana Devnet à l'adresse `Hqz7VhfujcK97uDEcspPab7TDUXMYLmsv68PLwkRTauu` ; le RPC du navigateur doit cibler Devnet.
- Les soldes du pool, l'exposition, les réclamations et transferts sont en micro-USDC entiers.
- Les prix et plafonds sont en cents USD entiers. Le versement correspond à la baisse en cents USD, plafonnée par la police, puis convertie à raison de 10 000 micro-USDC par cent.
- Une police exige deux attestations admissibles de prix inférieur, séparées par l'intervalle configuré et situées dans la durée de la police.

### 4. Observations de prix et protection

- L'agent collecte les prix USD de la boutique démo et écrit les observations dans PostgreSQL.
- Une demande de police est acceptée uniquement si le prix d'achat en cents USD entiers s'écarte d'au plus 2 % du dernier prix de la page enregistré.
- Les références de commande en double sont rejetées atomiquement ; l'API limite les demandes par utilisateur et par adresse IP.
- L'agent signe la création de police et les attestations. Les erreurs temporaires réseau ou base de données restent visibles et réessayables.

### 5. PostgreSQL et API

- L'API et l'agent utilisent des rôles PostgreSQL distincts, `wax_api` et `wax_agent` ; `wax_readonly` est en lecture seule.
- Les données utilisateur appliquent RLS avec `app.user_id` défini localement à la transaction.
- L'API gère l'authentification par code e-mail, les sessions révocables, les codes de transfert à usage unique, les portefeuilles, les demandes de protection, le tableau de bord, les commandes démo, les commissions et la liste d'attente.
- Les routes publiques renvoient uniquement des champs explicitement publics. Les codes e-mail et jetons de session sont stockés sous forme de hachages avec clé.
- Lancez `npm run test:db` depuis la racine pour la suite réelle PostgreSQL 16. Elle démarre un serveur isolé sans base externe.

### 6. Extension et boutique démo

- L'extension lit les commandes et prix USD uniquement depuis la boutique démo Wax.
- L'utilisateur choisit d'envoyer une commande ou de déclarer un produit démo ; aucune donnée n'est transmise avant cette action.
- La boutique démo et l'extension prennent en charge le français et l'anglais. Conservez les routes et comportements existants sauf nécessité de migration.

### 7. Frontière web et langues

- Les textes visibles du site et de la boutique démo sont en français ou en anglais ; l'anglais est la langue par défaut.
- Conservez les routes et comportements actuels du site. La refonte visuelle est hors périmètre de cette migration.

### 8. Configuration de déploiement

- Configurez `NEXT_PUBLIC_PROGRAM_ID=Hqz7VhfujcK97uDEcspPab7TDUXMYLmsv68PLwkRTauu` et le RPC Devnet pour le déploiement actuel.
- Configurez séparément le RPC et l'origine de l'API de production ; ne placez jamais de clés privées, mots de passe ou jetons Bearer dans les variables du navigateur.
- Les adresses de déploiement et identifiants doivent être provisionnés hors bande ; ne copiez aucune valeur des anciens environnements.

### 9. Rôles de base de données

- Appliquez `api/migrations/001_initial.sql` à `004_session_isolation.sql` en tant que propriétaire de la base.
- `wax_api` ne peut pas écrire les observations ni attestations. `wax_agent` ne peut pas lire les codes ni les sessions. `wax_readonly` ne peut rien écrire.
- L'API limite au niveau de la base l'accès aux polices, demandes, portefeuilles et sessions de chaque utilisateur authentifié.

### 10. Déclaration de produit

- L'extension ne permet de déclarer des produits que sur la boutique démo.
- Les montants déclarés et prix de page sont validés en cents USD entiers avant stockage.
- Les boutiques, devises et prix mal formés sont rejetés.

### 11. Affichage du pool

- Le client web lit le pool actuel et affiche les réserves et l'exposition en USDC.
- Les exemples de prix et estimations de versement utilisent les cents USD et la conversion fixe vers les micro-USDC.

### 12. Contributions

- Les événements d'affiliation et contributions sont enregistrés en cents USD et convertis en micro-USDC avec le ratio fixe.
- Les hachages de commande et contraintes d'idempotence en base empêchent les contributions en double.

### 13. Options de portefeuille

- L'utilisateur peut utiliser un portefeuille Solana pris en charge ou le parcours de portefeuille hébergé existant.
- Les adresses sont limitées à leur utilisateur. Un versement utilise l'instantané du portefeuille enregistré avec la police.

### 14. Assistance vocale

- Le client vocal ne reçoit que l'état des achats de l'utilisateur connecté, depuis le navigateur.
- Il ne doit jamais transmettre au fournisseur vocal l'e-mail, la référence de commande, l'adresse du portefeuille, le jeton d'accès ou la signature de transaction.
- Les réponses sont en français ou en anglais et doivent refléter les données actuelles de l'achat.
