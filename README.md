# Wax

## English

Wax is a price-protection prototype. A price agent checks a purchase, records the observed price on Solana, and can pay a USD-denominated difference in USDC when a qualifying price drop is confirmed by two attestations. The program is deployed on Solana Devnet; it is not deployed on Mainnet.

### Current implementation status

- The Anchor program and agent calculations use USD cents; one cent equals 10,000 micro-USDC.
- All supported store prices are USD; the agent stores integer cents and uses no exchange-rate conversion.
- The agent and web clients use PostgreSQL and the Wax API; the demo store and waitlist use API routes.
- The existing web and demo-store layouts are preserved; their visible copy is available in French and English.
- `npm run test:db` launches PostgreSQL 16 and verifies API integration, grants, row isolation, auth, limits, and demo-store operations.
- Anchor remains **UNVERIFIED** until the configured CI workflow runs successfully; the full audit is not marked ready.
- The baseline Anchor integration suite could not start because the local validator aborts on this host. See [`TEST_REPORT.md`](TEST_REPORT.md); the result remains **NOT READY**.

### Repository map

| Folder | Purpose |
|---|---|
| [`program/`](program/README.md) | Solana Anchor program, IDL, and tests |
| [`agent/`](agent/README.md) | USD price collection, policy worker, and watcher |
| [`api/`](api/README.md) | Initial TypeScript API and plain-PostgreSQL schema |
| [`extension/`](extension/README.md) | Chrome extension |
| [`web/`](web/README.md) | Existing website and dashboard; keep its layout unchanged |
| [`demo-store/`](demo-store/README.md) | Demonstration store |
| [`docs/`](docs/INTERFACES.md) | Cross-component contracts and current migration notes |

### Local checks

```bash
cd agent && npm test && npm run typecheck
cd api && npm test && npm run typecheck
npm run test:db
cd demo-store && npm test && npm run typecheck
cd web && npm test && npx tsc --noEmit
cd program && npx tsc --noEmit
cd program && cargo test -p wax
```

Running Anchor integration tests requires a working local Solana validator. Do not deploy, fund, or use real funds without explicit authorization.

## Français

Wax est un prototype de protection contre les baisses de prix. Un agent vérifie un achat, enregistre le prix observé sur Solana et peut verser en USDC la différence exprimée en USD lorsqu'une baisse admissible est confirmée par deux attestations. Le programme est déployé sur Solana Devnet ; il ne l'est pas sur Mainnet.

### État actuel de l'implémentation

- Le programme Anchor et les calculs de l'agent utilisent des cents USD ; un cent équivaut à 10 000 micro-USDC.
- Les prix pris en charge sont en USD ; l'agent stocke les cents entiers sans conversion de taux de change.
- L'agent et les clients web utilisent PostgreSQL et l'API Wax ; la boutique démo et la liste d'attente utilisent les routes de l'API.
- Les mises en page du site et de la boutique démo sont conservées ; leurs textes visibles sont disponibles en français et en anglais.
- Les tests d'intégration PostgreSQL de l'API couvrent l'isolation utilisateur, le cycle de vie des codes, les limites de débit, le consentement de la liste d'attente et les opérations de la boutique démo.
- Anchor reste **UNVERIFIED** jusqu'à la réussite de la CI configurée ; l'audit complet n'est pas déclaré prêt.

### Structure du dépôt

| Dossier | Rôle |
|---|---|
| [`program/`](program/README.md) | Programme Solana Anchor, IDL et tests |
| [`agent/`](agent/README.md) | Collecte des prix USD, worker de polices et surveillance |
| [`api/`](api/README.md) | Première version de l'API TypeScript et du schéma PostgreSQL |
| [`extension/`](extension/README.md) | Extension Chrome |
| [`web/`](web/README.md) | Site et tableau de bord existants ; conserver leur mise en page |
| [`demo-store/`](demo-store/README.md) | Boutique de démonstration |
| [`docs/`](docs/INTERFACES.md) | Contrats entre composants et notes de migration |

### Vérifications locales

```bash
cd agent && npm test && npm run typecheck
cd program && npx tsc --noEmit
cd program && cargo test -p wax
npm run test:db
```

Les tests d'intégration Anchor nécessitent un validateur Solana local fonctionnel. N'effectuez aucun déploiement, approvisionnement ou usage de fonds réels sans autorisation explicite.
