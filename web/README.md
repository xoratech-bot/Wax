# Wax web

## English

Wax's Next.js app (App Router, TypeScript), deployed on Vercel. This migration keeps the existing page structure and visual design; frontend changes here are limited to copy, locale, and the API/data integration needed by the dashboard.

| Route | What |
|---|---|
| `/` | Product overview, demo, live pool figures, and waitlist |
| `/app` | Devnet dashboard: French/English email-code sign-in, purchase history, payout wallet, and test USDC balance |
| `/pool` | Pool capacity, protection rules, recent policies, and Explorer links |
| `POST /api/waitlist` | Validates consent and forwards sign-ups to the Wax API |
| `POST /api/voice/session` | Validates the Wax API bearer session and returns a private ElevenLabs conversation token |

### Run

```bash
cp .env.example .env.local
npm install
npm run dev
```

The dashboard, waitlist, and pool data use the Wax API.

### Environment

| Variable | Where | What |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | browser | Wax API origin, e.g. `http://127.0.0.1:8787`; use HTTPS in production |
| `WAX_API_URL` | server only | Optional API origin override for server-side requests |
| `NEXT_PUBLIC_SOLANA_RPC` | browser | Devnet RPC URL |
| `NEXT_PUBLIC_PROGRAM_ID` | browser | Set only after a new Wax program is deployed |
| `NEXT_PUBLIC_USDC_MINT` | browser | Set only after a new test mint is configured |
| `NEXT_PUBLIC_POLLAR_API_KEY` | browser | Optional publishable testnet key for the Google/email wallet |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID` | server only | Optional voice support; never expose or commit these values |

Set exact CORS origins on the API. On Vercel, use `web` as the root directory and configure these variables in project settings.

## Français

Application Next.js de Wax (App Router, TypeScript), déployée sur Vercel. Cette migration conserve la structure des pages et le design existants ; les changements frontend portent sur les textes, les langues et l'intégration API/données nécessaire au tableau de bord.

| Route | Description |
|---|---|
| `/` | Présentation du produit, démo, chiffres de la réserve et liste d'attente |
| `/app` | Tableau de bord devnet : connexion par code e-mail en français/anglais, achats, portefeuille de versement et solde USDC de test |
| `/pool` | Capacité de la réserve, règles de protection, polices récentes et liens Explorer |
| `POST /api/waitlist` | Vérifie le consentement et transmet les inscriptions à l'API Wax |
| `POST /api/voice/session` | Vérifie la session Bearer de l'API Wax et renvoie un jeton de conversation ElevenLabs privé |

### Lancement

```bash
cp .env.example .env.local
npm install
npm run dev
```

Le tableau de bord, la liste d'attente et les données du pool utilisent l'API Wax.

### Variables d'environnement

| Variable | Emplacement | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | navigateur | Origine de l'API Wax, par ex. `http://127.0.0.1:8787` ; HTTPS en production |
| `WAX_API_URL` | serveur uniquement | Surcharge facultative de l'origine API pour les requêtes serveur |
| `NEXT_PUBLIC_SOLANA_RPC` | navigateur | URL RPC devnet |
| `NEXT_PUBLIC_PROGRAM_ID` | navigateur | À renseigner uniquement après le déploiement d'un nouveau programme Wax |
| `NEXT_PUBLIC_USDC_MINT` | navigateur | À renseigner uniquement après la configuration d'un nouveau mint de test |
| `NEXT_PUBLIC_POLLAR_API_KEY` | navigateur | Clé de test publique facultative pour le portefeuille Google/e-mail |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID` | serveur uniquement | Assistance vocale facultative ; ne jamais exposer ni versionner ces valeurs |

Configurez les origines CORS exactes dans l'API. Sur Vercel, choisissez `web` comme dossier racine et configurez les variables dans les paramètres du projet.
