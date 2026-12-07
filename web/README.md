# Wax web

## English

Wax's Next.js app (App Router, TypeScript). Design system: **Pacifique** (ink, blue, mint, slate), English first, French second. Frontend work is limited to look, components, copy and the existing API integration: routes, API responses and money fields are unchanged. See [`docs/FRONTEND_BRIEF.md`](../docs/FRONTEND_BRIEF.md) for the design rules.

| Route | What |
|---|---|
| `/` | Landing: hero, how it works, demo, live pool figures, waitlist (always on the ink background) |
| `/app` | Dashboard: email-code sign-in, protected purchases, refunds, refund wallet (always light) |
| `/pool` | The Wax pool: reserves, exposure, rules, recent protections, Explorer links (ink background) |
| `/design` | Design preview with **sample data** (colours, buttons, status chips, a filled dashboard). Not indexed, not linked from the site |
| `POST /api/waitlist` | Validates consent and forwards sign-ups to the Wax API |
| `POST /api/voice/session` | Validates the Wax API bearer session and returns a private voice-conversation token |

### Run

```bash
cp .env.example .env.local
npm install
npm run dev          # http://localhost:3000
```

The dashboard, waitlist and pool use the Wax API (`api/`, itself backed by PostgreSQL). Without it, `/app` cannot sign in and `/pool` shows its error state: use `/design` to review the interface without any backend or blockchain.

### Checks

```bash
npx tsc --noEmit && npm test && npm run build
```

### Where the design lives

| File | Role |
|---|---|
| `app/brand.css` | Pacifique tokens and overrides. **Imported last** in `app/layout.tsx`: it wins over the two files below |
| `app/globals.css`, `app/blocks.css` | Layout and components inherited from the first version. Their colours now come from the tokens in `brand.css` |
| `app/i18n-copy.ts`, `app/app/copy.ts`, `app/pool/copy.ts` | All text, English and French |
| `app/design/` | The `/design` preview |
| `lib/money.ts` | Money formatting (`$5.00` in English, `5,00 $` in French) |

### Environment

| Variable | Where | What |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | browser | Wax API origin, e.g. `http://127.0.0.1:8787`; use HTTPS in production |
| `WAX_API_URL` | server only | Optional API origin override for server-side requests |
| `NEXT_PUBLIC_SOLANA_RPC` | browser | Devnet RPC URL |
| `NEXT_PUBLIC_PROGRAM_ID` | browser | Set only after the new Wax program is deployed (without it, `/pool` shows its error state) |
| `NEXT_PUBLIC_USDC_MINT` | browser | Set only after a new test mint is configured |
| `NEXT_PUBLIC_POLLAR_API_KEY` | browser | Optional publishable testnet key for the Google/email wallet |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID` | server only | Optional voice support; never expose or commit these values |

Set exact CORS origins on the API. On Vercel, use `web` as the root directory and configure these variables in project settings.

### Good to know

- **Slow first clicks in development.** `npm run dev` compiles each page on first visit. For a demo, use `npm run build && npm run start`.
- **Odd translations in Chrome** (for example "Piscine" for "Pool"): Chrome's automatic translation is rewriting the page. Choose "Never translate this site".
- Environment variables are read at start-up: restart the dev server after editing `.env.local`.

## Français

Application Next.js de Wax (App Router, TypeScript). Système de design : **Pacifique** (encre, bleu, menthe, ardoise), anglais d'abord, français ensuite. Le travail frontend se limite à l'apparence, aux composants, aux textes et à l'intégration API existante : les routes, les réponses de l'API et les montants ne changent pas. Les règles de design sont dans [`docs/FRONTEND_BRIEF.md`](../docs/FRONTEND_BRIEF.md).

| Route | Description |
|---|---|
| `/` | Page d'accueil : hero, comment ça marche, démo, chiffres en direct de la cagnotte, liste d'attente (toujours sur fond encre) |
| `/app` | Tableau de bord : connexion par code e-mail, achats protégés, remboursements, portefeuille de remboursement (toujours clair) |
| `/pool` | La cagnotte Wax : réserves, exposition, règles, protections récentes, liens Explorer (fond encre) |
| `/design` | Aperçu du design avec des **données d'exemple** (couleurs, boutons, pastilles de statut, tableau de bord rempli). Non indexé, sans lien depuis le site |
| `POST /api/waitlist` | Vérifie le consentement et transmet les inscriptions à l'API Wax |
| `POST /api/voice/session` | Vérifie la session Bearer de l'API Wax et renvoie un jeton de conversation vocale privé |

### Lancement

```bash
cp .env.example .env.local
npm install
npm run dev          # http://localhost:3000
```

Le tableau de bord, la liste d'attente et la cagnotte utilisent l'API Wax (`api/`, elle-même adossée à PostgreSQL). Sans elle, `/app` ne peut pas se connecter et `/pool` affiche son état d'erreur : utilise `/design` pour relire l'interface sans backend ni blockchain.

### Vérifications

```bash
npx tsc --noEmit && npm test && npm run build
```

### Où vit le design

| Fichier | Rôle |
|---|---|
| `app/brand.css` | Tokens Pacifique et surcharges. **Importé en dernier** dans `app/layout.tsx` : il l'emporte sur les deux fichiers suivants |
| `app/globals.css`, `app/blocks.css` | Mise en page et composants hérités de la première version. Leurs couleurs viennent maintenant des tokens de `brand.css` |
| `app/i18n-copy.ts`, `app/app/copy.ts`, `app/pool/copy.ts` | Tous les textes, anglais et français |
| `app/design/` | L'aperçu `/design` |
| `lib/money.ts` | Format des montants (`$5.00` en anglais, `5,00 $` en français) |

### Variables d'environnement

Les variables sont celles du tableau anglais ci-dessus. `NEXT_PUBLIC_PROGRAM_ID` ne se renseigne qu'après le déploiement du nouveau programme Wax : sans elle, `/pool` affiche son état d'erreur. Ne jamais versionner les clés `ELEVENLABS_*` ni la clé Pollar.

### Bon à savoir

- **Premiers clics lents en développement.** `npm run dev` compile chaque page à la première visite. Pour une démonstration, utilise `npm run build && npm run start`.
- **Traductions étranges dans Chrome** (par exemple « Piscine » pour « Pool ») : c'est la traduction automatique de Chrome qui réécrit la page. Choisis « Ne jamais traduire ce site ».
- Les variables d'environnement sont lues au démarrage : relance le serveur après avoir modifié `.env.local`.