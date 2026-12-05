export type Lang = 'fr' | 'en';
export const LANGS: Lang[] = ['fr', 'en'];
export const LANG_COOKIE = 'lang';

export function resolveLang(saved: string | undefined, accept: string): Lang {
  if (saved === 'fr' || saved === 'en') return saved;
  return /^\s*fr\b/i.test(accept) ? 'fr' : 'en';
}

const PRODUCTS_FR: Record<string, { name: string; description: string }> = {
  'aurora-anc-headphones': {
    name: 'Casque sans fil Aurora ANC',
    description: 'Réduction active du bruit, 40 heures d’autonomie, recharge rapide et conception pliable.',
  },
  'pulse-2-smartwatch': {
    name: 'Montre connectée Pulse 2, 44 mm',
    description: 'Écran AMOLED, suivi du rythme cardiaque et du sommeil, 7 jours d’autonomie, étanchéité 5 ATM.',
  },
  'wave-mini-speaker': {
    name: 'Enceinte Bluetooth portable Wave Mini',
    description: 'Son à 360°, étanchéité IPX7 et 12 heures d’écoute.',
  },
  'volt-20000-power-bank': {
    name: 'Batterie externe Volt 20 000 mAh à charge rapide',
    description: 'USB-C PD 65 W, recharge de trois appareils et écran numérique.',
  },
  'k87-mechanical-keyboard': {
    name: 'Clavier mécanique K87 RGB',
    description: 'Switches remplaçables à chaud, éclairage RGB, boîtier en aluminium et USB-C.',
  },
  'r5-robot-vacuum': {
    name: 'Aspirateur robot R5 à navigation laser',
    description: 'Cartographie LiDAR, aspiration 4 000 Pa, fonction lavage et contrôle par application.',
  },
};

const CATEGORIES_FR: Record<string, string> = {
  Audio: 'Audio',
  Wearables: 'Objets connectés',
  Accessories: 'Accessoires',
  Computers: 'Informatique',
  Home: 'Maison',
};

export const productName = (lang: Lang, slug: string, name: string) =>
  (lang === 'fr' && PRODUCTS_FR[slug]?.name) || name;
export const productDescription = (lang: Lang, slug: string, description: string) =>
  (lang === 'fr' && PRODUCTS_FR[slug]?.description) || description;
export const categoryName = (lang: Lang, category: string) =>
  (lang === 'fr' && CATEGORIES_FR[category]) || category;

export const copy = {
  fr: {
    switchLabel: 'Langue',
    bannerA: 'Bienvenue dans la ',
    bannerStrong: 'boutique de démonstration Wax',
    bannerB: '. Aucun paiement réel ni envoi de produit.',
    searchPlaceholder: 'Rechercher un produit ou une marque',
    search: 'Rechercher',
    footerNote: 'Boutique fictive créée pour la démonstration Wax. Les marques et produits ne sont pas réels.',
    footerPerks: ['Livraison offerte', 'Retours faciles sous 14 jours', 'Paiement démo : aucune carte requise'],
    storeName: 'Boutique démo',

    categories: 'Catégories',
    allProducts: 'Tous les produits',
    kickerDrop: (off: number) => `Prix en baisse · ${off} % de réduction`,
    kickerDefault: 'Les offres du moment',
    heroTitle: 'Les prix tech de la semaine',
    heroNow: 'maintenant',
    heroCta: 'Voir le produit',
    trust: [
      ['Livraison offerte', 'Pour chaque commande'],
      ['Expédition demain', 'Pour les produits en stock'],
      ['Retours sous 14 jours', 'Gratuits et sans motif'],
      ['Achats en confiance', 'Paiement de démonstration'],
    ],
    weekly: 'Sélection de la semaine',
    results: (q: string) => `Résultats pour « ${q} »`,
    count: (n: number) => `${n} produit${n === 1 ? '' : 's'}`,
    empty: 'Aucun produit ne correspond à votre recherche.',
    backToAll: 'Voir tous les produits',
    soldOut: 'Épuisé',
    freeShipping: 'Livraison offerte',
    outOfStock: 'Indisponible',
    off: (off: number) => `${off} % de réduction`,

    products: 'Produits',
    inStock: 'En stock · expédition demain',
    buy: 'Acheter (démo)',
    perks: ['Livraison offerte dès demain', 'Retours gratuits sous 14 jours', 'Paiement démo : aucune carte requise'],
    description: 'Description',
    brand: 'Marque',
    category: 'Catégorie',
    sku: 'Référence',
    seller: 'Vendeur',

    orderPlaced: 'Commande enregistrée',
    orderReturned: 'Commande remboursée',
    orderPlacedNote: 'Merci ! Cette commande de démonstration n’a été ni payée ni expédiée.',
    orderReturnedNote: 'Le retour est terminé. Aucun paiement réel n’avait été effectué.',
    qty: 'Quantité : 1',
    orderNo: 'N° de commande',
    date: 'Date',
    paid: 'Montant',
    continueShopping: 'Continuer mes achats',
    dateLocale: 'fr-FR',

    adminSignIn: 'Connexion administrateur',
    adminTitle: 'Administration',
    adminNotConfigured: 'ADMIN_PASSWORD n’est pas défini. Ajoutez-le à demo-store/.env.local (ou au projet Vercel), puis redémarrez.',
    password: 'Mot de passe',
    wrongPassword: 'Mot de passe incorrect.',
    signIn: 'Se connecter',
  },
  en: {
    switchLabel: 'Language',
    bannerA: 'Welcome to the ',
    bannerStrong: 'Wax demo store',
    bannerB: '. No real payment is taken and nothing is shipped.',
    searchPlaceholder: 'Search products or brands',
    search: 'Search',
    footerNote: 'A fictional store for the Wax demo. The brands and products are not real.',
    footerPerks: ['Free shipping', 'Easy 14-day returns', 'Demo checkout: no card details asked'],
    storeName: 'Demo Store',

    categories: 'Categories',
    allProducts: 'All products',
    kickerDrop: (off: number) => `Price dropped · ${off}% off`,
    kickerDefault: 'Featured deals',
    heroTitle: "This week's tech prices",
    heroNow: 'now',
    heroCta: 'View product',
    trust: [
      ['Free shipping', 'On every order'],
      ['Ships tomorrow', 'Items in stock'],
      ['14-day returns', 'Free, no questions'],
      ['Safe shopping', 'Demo checkout'],
    ],
    weekly: "This week's picks",
    results: (q: string) => `Results for “${q}”`,
    count: (n: number) => `${n} ${n === 1 ? 'product' : 'products'}`,
    empty: 'No products match your search.',
    backToAll: 'Back to all products',
    soldOut: 'Sold out',
    freeShipping: 'Free shipping',
    outOfStock: 'Out of stock',
    off: (off: number) => `${off}% off`,

    products: 'Products',
    inStock: 'In stock · ships tomorrow',
    buy: 'Buy (demo)',
    perks: ['Free shipping, at your door tomorrow', 'Free returns within 14 days', 'Demo checkout: no card details asked'],
    description: 'Description',
    brand: 'Brand',
    category: 'Category',
    sku: 'Product code',
    seller: 'Seller',

    orderPlaced: 'Order received',
    orderReturned: 'Order returned',
    orderPlacedNote: 'Thank you! This demo order was not paid for and nothing will be shipped.',
    orderReturnedNote: 'The return is complete. No real payment was taken.',
    qty: 'Qty 1',
    orderNo: 'Order no',
    date: 'Date',
    paid: 'Amount',
    continueShopping: 'Continue shopping',
    dateLocale: 'en-GB',

    adminSignIn: 'Admin sign-in',
    adminTitle: 'Administration',
    adminNotConfigured: 'ADMIN_PASSWORD is not set. Add it to demo-store/.env.local (or the Vercel project) and restart.',
    password: 'Password',
    wrongPassword: 'Wrong password.',
    signIn: 'Sign in',
  },
} satisfies Record<Lang, unknown>;

export type Copy = (typeof copy)['fr'];
