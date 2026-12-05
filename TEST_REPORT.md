# Wax test report / Rapport de tests Wax

**Date:** 2026-12-05  
**Verdict:** **NOT READY / NON PRÊT**. The application and PostgreSQL integration suites pass. Anchor remains **UNVERIFIED** because its CI workflow has not run green.

## Latest verification / Vérifications récentes

| Area / Domaine | Command / Commande | Result / Résultat |
|---|---|---|
| Agent | `cd agent && npm run typecheck && npm test` | Typecheck passed; 54 tests passed. |
| API unit tests | `cd api && npm run typecheck && npm test` | Typecheck passed; 3 passed, 1 PostgreSQL test skipped without a database URL. |
| API PostgreSQL integration | `npm run test:db` | PostgreSQL 16.16 launched from the test command; 1 integration test passed. Covers role grants, direct-SQL and HTTP row isolation, hashed/expiring/one-time login and handoff codes, attempt lockout, logout/session expiry, per-email/IP limits, policy price tolerance/concurrency/daily limits, integer money columns and conversion, public response privacy, and waitlist validation/deduplication/rate limits. |
| Browser extension | `cd extension && npm test` | 25 passed, 0 failed. Uses USD-cent order parsing. |
| Demo store | `cd demo-store && npx tsc --noEmit && npm test && npm run build` | Typecheck passed; 8 tests passed; production build passed. English is the default, with French selected when preferred by the browser or saved. |
| Web application | `cd web && npx tsc --noEmit && npm test && npm run build` | Typecheck passed; 61 tests passed; production build passed with no deployment ID configured. English is the default, with French selected when preferred by the browser or saved. |
| Solana program unit tests | `cd program && cargo test -p wax` | 4 passed, 0 failed. |
| Anchor build | `cd program && ~/.avm/bin/anchor-0.31.1 build` | Attempted without a validator; `cargo-build-sbf` did not finish within 15 minutes and was stopped. Build result is unverified. |
| Program test formatting | `cd program && npx prettier --write tests && npm run lint` | Formatting and lint passed. TypeScript check is blocked because the unfinished Anchor build did not generate `target/types/wax`. |
| Anchor validator integration | `anchor test` | **UNVERIFIED**. Do not run a local validator on this host: the CPU lacks AVX and Docker is unavailable. No Anchor assertions have passed here. |

## Anchor CI / CI Anchor

`.github/workflows/anchor.yml` is configured for pushes, pull requests, and manual dispatch. It runs `program/scripts/docker.sh` with `yarn install && anchor build && anchor test`. The workflow has not produced a green run, so Anchor is still **UNVERIFIED** and the project is not READY. This workspace has no Git repository, so the workflow cannot be committed or pushed from here.

The on-chain contract and tests use integer USD cents. The agent accepts USD prices only and does not perform currency conversion.

## Backend and frontend status / État backend et frontend

- The agent uses PostgreSQL through the `pg` driver and the least-privilege `wax_agent` role.
- The extension, web application, demo store, and waitlist use the Wax API. No active source or manifest in these areas contains an obsolete backend SDK or project key.
- The demo store uses server-side API routes for its catalog and orders, with USD-cent prices. Its existing routes and visual layout remain intact.
- User-visible web and demo-store text, plus extension order-card text, are French/English. The web and demo store default to English. The frontend has not been redesigned; it is ready for a separate frontend specialist to modernize while preserving the existing routes.

The obsolete-backend and legacy-brand source/file scans returned no matches. The regional-market scan found no prohibited source strings or locale files; its only case-insensitive match was a coincidental byte sequence in the SHA-512 integrity value in `program/yarn.lock`.
The repository secret-pattern scan found no private-key PEMs, JWTs, provider tokens, or 64-byte JSON keypairs. The temporary database password is generated at runtime.

## Français

Les tests PostgreSQL sur une instance isolée PostgreSQL 16.16 passent. La suite Anchor reste **NON VÉRIFIÉE** jusqu'à une exécution CI verte ; le projet ne doit pas être déclaré prêt avant ce résultat. Le validateur local n'a pas été relancé : le processeur ne prend pas en charge AVX et Docker n'est pas disponible.

Le workflow Anchor est présent dans `.github/workflows/anchor.yml`, mais il n'a pas encore produit de résultat vert. L'espace de travail n'étant pas un dépôt Git, il est impossible de le committer ou de le pousser depuis cet environnement.

L'agent utilise PostgreSQL via `pg` et le rôle à privilèges minimaux `wax_agent`. L'extension, le site web, la boutique démo et la liste d'attente utilisent l'API Wax. `npm run test:db` lance PostgreSQL 16.16 et vérifie l'isolation RLS, les rôles, l'authentification, les limites, la boutique démo et les montants entiers. Tous les montants sont en cents USD ; aucune conversion de devise n'est effectuée.

Les textes visibles du site et de la boutique démo, ainsi que ceux de la carte de commande de l'extension, sont disponibles en français et en anglais. Le site et la boutique démo utilisent l'anglais par défaut et le français si le navigateur ou un choix enregistré le demande. La structure visuelle et les routes existantes sont conservées ; une autre IA spécialisée peut maintenant moderniser le frontend sans devoir rétablir les intégrations backend.

Les scans de l'ancien fournisseur backend et de l'ancienne marque ne trouvent aucun fichier ni texte source. L'audit des régions et enseignes ne trouve aucune chaîne source ni locale interdite. Le seul faux positif est une suite d'octets fortuite dans la valeur d'intégrité SHA-512 de `program/yarn.lock`.
Le scan des secrets ne trouve aucune clé privée PEM, aucun JWT, jeton fournisseur ni tableau JSON de 64 octets. Le mot de passe de la base temporaire est généré à l'exécution.
