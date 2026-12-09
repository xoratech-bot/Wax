# Wax program / Programme Wax

## English

Wax's Anchor program (Anchor 0.31.1). The contract shared with the agent, web app, and extension is documented in [`docs/INTERFACES.md`](../docs/INTERFACES.md). The client IDL is [`idl/wax.json`](idl/wax.json), with TypeScript types in [`idl/wax.ts`](idl/wax.ts).

The program is deployed on Solana Devnet at `Hqz7VhfujcK97uDEcspPab7TDUXMYLmsv68PLwkRTauu`. Deployment transaction: [2aGNqsDfRbr52mqbGHZyg7q3uvXhppHYCQnY2YxVH6zJbsgUe2d3ZSU9D4xAkfxEUN4qbHNwUyeMyoVVBDieYfgR](https://explorer.solana.com/tx/2aGNqsDfRbr52mqbGHZyg7q3uvXhppHYCQnY2YxVH6zJbsgUe2d3ZSU9D4xAkfxEUN4qbHNwUyeMyoVVBDieYfgR?cluster=devnet). This is a Devnet deployment, not Mainnet.

| File | Purpose |
|---|---|
| `programs/wax/src/lib.rs` | Instructions, account validation, and events |
| `programs/wax/src/state.rs` | Pool, LP, policy, and attestation state |
| `programs/wax/src/error.rs` | Program errors |
| `tests/wax.ts` | Local-validator integration tests |
| `idl/` | Built client IDL and TypeScript types |
| `scripts/setup-devnet.ts` | Devnet setup and pool configuration |
| `scripts/docker.sh` | Runs Anchor in Docker |
| `scripts/check-deps.js` | Checks Solana Rust toolchain compatibility |
| `Dockerfile` | Ubuntu 24.04, Rust, Solana 2.3.13, Anchor 0.31.1, and Node 22 |

### Build and test

With Rust, Solana CLI 2.3.13, and Anchor 0.31.1 installed:

```bash
yarn install
anchor build
cp target/idl/wax.json idl/wax.json
cp target/types/wax.ts idl/wax.ts
anchor test
```

Or use Docker:

```bash
./scripts/docker.sh "yarn install && anchor build && cp target/idl/wax.json idl/wax.json && cp target/types/wax.ts idl/wax.ts && anchor test"
```

The Docker script keeps build and test data in named volumes. Do not mount or publish wallet secrets. Commit the rebuilt IDL and types after a program change.

The local integration suite uses a 2-second attestation gap and short policy windows. The pool is upgradeable so tests can verify that only the upgrade authority initializes it.

### Devnet safety

The deployment and setup commands below are instructions only; they have not been run for this Wax program. Never deploy or fund a pool without explicit authorization and a reviewed key-management plan.

```bash
./scripts/docker.sh "anchor deploy --provider.cluster devnet"
./scripts/docker.sh "anchor run setup-devnet --provider.cluster devnet"
```

### Keys

- The admin wallet controls program upgrades, pool administration, and the test mint.
- The program keypair is sensitive. Never commit or print its secret contents.
- The agent key is separate; only its public key belongs in pool configuration.

## Français

Le programme Anchor de Wax (Anchor 0.31.1). Le contrat partagé avec l'agent, l'application web et l'extension est décrit dans [`docs/INTERFACES.md`](../docs/INTERFACES.md). L'IDL client est [`idl/wax.json`](idl/wax.json), avec ses types TypeScript dans [`idl/wax.ts`](idl/wax.ts).

L'identifiant configuré est un nouvel espace réservé local pour la compilation ; le programme **n'a pas été déployé**. Créez une identité de déploiement neuve et mettez à jour la configuration Anchor, le code et l'IDL avant le déploiement. Ne réutilisez aucune ancienne adresse.

| Fichier | Rôle |
|---|---|
| `programs/wax/src/lib.rs` | Instructions, validation des comptes et événements |
| `programs/wax/src/state.rs` | État du pool, des parts LP, des polices et des attestations |
| `programs/wax/src/error.rs` | Erreurs du programme |
| `tests/wax.ts` | Tests d'intégration avec un validateur local |
| `idl/` | IDL client compilée et types TypeScript |
| `scripts/setup-devnet.ts` | Configuration du pool sur Devnet |
| `scripts/docker.sh` | Exécution d'Anchor dans Docker |
| `scripts/check-deps.js` | Vérification de compatibilité avec Rust/Solana |
| `Dockerfile` | Ubuntu 24.04, Rust, Solana 2.3.13, Anchor 0.31.1 et Node 22 |

### Compilation et tests

Avec Rust, Solana CLI 2.3.13 et Anchor 0.31.1 installés :

```bash
yarn install
anchor build
cp target/idl/wax.json idl/wax.json
cp target/types/wax.ts idl/wax.ts
anchor test
```

Ou utilisez Docker :

```bash
./scripts/docker.sh "yarn install && anchor build && cp target/idl/wax.json idl/wax.json && cp target/types/wax.ts idl/wax.ts && anchor test"
```

Le script Docker conserve les données de compilation et de test dans des volumes nommés. Ne montez et ne publiez aucun secret de portefeuille. Après chaque modification du programme, mettez à jour l'IDL et ses types, puis validez-les.

La suite d'intégration locale utilise un délai de deux secondes entre attestations et des fenêtres de police courtes. Le pool est configurable pour vérifier que seule l'autorité de mise à niveau peut l'initialiser.

### Sécurité Devnet

Les commandes de déploiement et de configuration ci-dessous sont fournies à titre indicatif ; elles n'ont pas été exécutées pour Wax. Ne déployez pas et n'approvisionnez pas de pool sans autorisation explicite et plan de gestion des clés validé.

```bash
./scripts/docker.sh "anchor deploy --provider.cluster devnet"
./scripts/docker.sh "anchor run setup-devnet --provider.cluster devnet"
```

### Clés

- Le portefeuille administrateur contrôle les mises à niveau, l'administration du pool et le jeton de test.
- La clé du programme est sensible. Ne validez et n'affichez jamais son secret.
- La clé de l'agent est distincte ; seule sa clé publique doit figurer dans la configuration du pool.
