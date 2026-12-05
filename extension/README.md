# Wax browser extension / Extension de navigateur Wax

## English

The Manifest V3 extension connects demo-store orders to Wax. Prices are read and sent as integer USD cents. The interface supports English and French.

### Load in Chrome

1. Open `chrome://extensions` and enable **Developer mode**.
2. Select **Load unpacked** and choose this `extension/` folder.
3. Pin the Wax icon, sign in with an email code, and save a Solana payout address.
4. Place a demo order. On its confirmation page, choose **Protect** to submit it to the Wax API.

On the demo store's product page, the extension can read the USD price and let the user report the purchase. Nothing is sent until the user confirms. The extension also checks for payouts while signed in and supports one-time sign-in handoff from the Wax dashboard.

The popup's language choice is saved and also applies to an open order card. The default follows the browser language when available, otherwise French.

After changing extension files, reload the extension in `chrome://extensions` and refresh the demo-store tab.

### Main files

| File | Purpose |
|---|---|
| `manifest.json` | Declares demo-store order pages, browser permissions, and API host |
| `lib/order.js` | Reads demo order attributes or schema.org `Order` data as USD cents |
| `lib/product.js` | Reads USD product data from the demo store |
| `content.js` | Renders the order card and sends only after user confirmation |
| `lib/i18n.js` | English and French text and currency formatting |
| `lib/api.js` | Calls the PostgreSQL-backed Wax API with the user's bearer session |
| `background.js` | Keeps session tokens out of page scripts and handles payout notifications |
| `lib/handoff.js` | Handles one-time sign-in handoff from the Wax web dashboard |

### Tests

```sh
cd extension
npm test
```

The Node test suite covers USD-cent order and product parsing, wallet validation, API behavior, and English/French copy.

## Français

L'extension Manifest V3 relie les commandes de la boutique démo à Wax. Les prix sont lus et transmis en cents USD entiers. L'interface est disponible en français et en anglais.

### Installation dans Chrome

1. Ouvrez `chrome://extensions` et activez le **mode développeur**.
2. Cliquez sur **Charger l'extension non empaquetée** et choisissez le dossier `extension/`.
3. Épinglez l'icône Wax, connectez-vous avec un code reçu par e-mail et enregistrez une adresse Solana de versement.
4. Passez une commande démo. Sur la page de confirmation, choisissez **Protéger** pour l'envoyer à l'API Wax.

Sur la page produit de la boutique démo, l'extension peut lire le prix USD et permettre à l'utilisateur de déclarer l'achat. Aucune donnée n'est transmise avant confirmation. Connectée, l'extension vérifie également les versements et accepte le transfert de connexion à usage unique du tableau de bord Wax.

La langue choisie dans la fenêtre est enregistrée et s'applique aussi à une carte de commande déjà ouverte. Par défaut, la langue du navigateur est utilisée si elle est prise en charge ; sinon, le français est choisi.

Après toute modification, rechargez l'extension dans `chrome://extensions`, puis actualisez l'onglet de la boutique démo.

### Fichiers principaux

| Fichier | Rôle |
|---|---|
| `manifest.json` | Déclare les pages de commande démo, les permissions et l'hôte de l'API |
| `lib/order.js` | Lit les attributs ou le schéma `Order` et convertit le prix en cents USD |
| `lib/product.js` | Lit les données USD d'un produit de la boutique démo |
| `content.js` | Affiche la carte et n'envoie les données qu'après confirmation |
| `lib/i18n.js` | Textes français/anglais et formatage monétaire |
| `lib/api.js` | Appelle l'API Wax PostgreSQL avec la session Bearer de l'utilisateur |
| `background.js` | Protège les jetons contre les scripts de page et gère les notifications |
| `lib/handoff.js` | Gère le transfert de connexion à usage unique depuis le tableau de bord Wax |

### Tests

```sh
cd extension
npm test
```

La suite Node couvre l'analyse des commandes et produits en cents USD, la validation des portefeuilles, le comportement de l'API et les textes anglais/français.
