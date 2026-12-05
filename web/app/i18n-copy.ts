// Front-page copy in English and French; the language switch saves its choice in the `lang` cookie.

export type Lang = "fr" | "en";
export const LANG_COOKIE = "lang";

export type WaitlistError = "invalid_request" | "invalid_email" | "consent_required" | "not_open" | "rate_limited" | "server_error" | "offline";

export function resolveLang(saved: string | undefined, accept: string): Lang {
  if (saved === "fr" || saved === "en") return saved;
  return /^\s*fr\b/i.test(accept) ? "fr" : "en";
}

export const copy = {
  fr: {
    switchLabel: "Langue",
    nav: { label: "Page", how: "Fonctionnement", try: "Essayer", numbers: "Chiffres", about: "À propos" },
    hero: {
      title: "Le prix baisse ? Récupérez la différence.",
      lead: "Vous avez acheté un produit dont le prix a ensuite baissé ? Wax surveille son prix pendant 30 jours et vous verse la différence en USDC sur Solana. Vous n’avez rien à faire.",
      tryDemo: "Essayer la boutique démo",
      openApp: "Ouvrir le tableau de bord",
      devnet: "Fonctionne actuellement sur Solana devnet avec des USDC de test.",
      receipt: {
        paid: "Prix payé",
        lowest: "Prix le plus bas",
        diff: "Différence",
        usdc: (usdc: string) => `≈ ${usdc} sur votre portefeuille`,
        caption: "Exemple : un casque dont le prix baisse en 30 jours.",
      },
    },
    how: {
      title: "Fonctionnement",
      steps: [
        {
          title: "Faites vos achats",
          body: "Faites vos achats avec l’extension Wax, puis cliquez sur « Protéger » sur la page de commande. L’agent vérifie le prix en boutique et inscrit la protection sur Solana.",
        },
        {
          title: "Nous surveillons pendant 30 jours",
          body: "Si le prix baisse et reste bas pendant au moins 24 heures, vous recevez la différence. Les baisses nocturnes de quelques heures ne comptent pas.",
        },
        {
          title: "La différence arrive sur votre portefeuille",
          body: "La différence est convertie en USDC selon un ratio fixe de 1 USD pour 1 USDC, puis envoyée sur votre portefeuille. Jusqu’à 5 USDC par achat.",
        },
      ],
      chart: {
        label: "Graphique de prix sur 30 jours : une baisse nocturne de quelques heures n’est pas payée, une baisse qui dure 24 heures l’est.",
        paid: "Prix payé",
        shortDip: "Quelques heures : non payé",
        held: "24 heures",
        payout: "Payé",
        start: "Achat",
        end: "Jour 30",
      },
      why: {
        title: "Pourquoi 24 heures ?",
        body: "Le prix doit rester inférieur pendant au moins 24 heures avant qu’un versement soit possible. Cela évite de traiter les baisses temporaires comme des réductions durables.",
      },
    },
    video: {
      title: "Voir la démo",
      soon: "La vidéo de démonstration sera bientôt disponible.",
      frameTitle: "Vidéo de démonstration Wax",
    },
    tryIt: {
      title: "Essayez par vous-même",
      demo: {
        name: "Boutique démo",
        body: "Elle fonctionne comme une vraie boutique. Lorsque l’administrateur baisse un prix, la réduction apparaît sur la page et la protection s’active.",
        link: "Ouvrir la boutique démo",
      },
      extension: {
        name: "Extension Chrome",
        body: "Pas encore disponible sur le Chrome Web Store. Téléchargez le code, activez le mode développeur sur chrome://extensions, cliquez sur « Charger l’extension non empaquetée » et choisissez le dossier « extension ».",
        link: "Étapes d’installation",
      },
      app: {
        name: "Tableau de bord",
        body: "Retrouvez vos achats protégés, leurs graphiques de prix, l’état des baisses et vos versements. Connectez Phantom ou créez un portefeuille avec Google ou votre e-mail.",
        link: "Ouvrir le tableau de bord",
      },
      pool: {
        name: "Réserve",
        body: "Consultez les réserves, les règles et chaque protection inscrite sur la chaîne, en direct sur devnet.",
        link: "Voir la réserve",
      },
    },
    numbers: {
      title: "Chiffres",
      dataTitle: "Règles de versement",
      data: [
        ["Durée de surveillance", "30 jours"],
        ["Durée minimale de baisse", "24 heures"],
        ["Plafond par achat", "5 USDC"],
        ["Conversion", "1 USD = 1 USDC"],
      ],
      dataNote: "Les prix sont stockés en cents USD entiers. La conversion en micro-USDC utilise un ratio fixe.",
      liveTitle: "La réserve en direct",
      live: {
        reserves: "Réserves",
        active: "Protections actives",
        paid: "Total versé",
        testers: "Testeurs",
      },
      liveNote: "Données lues sur Solana devnet.",
      poolLink: "Détails de la réserve",
    },
    about: {
      title: "À propos de Wax",
      model: {
        title: "Modèle économique",
        body: "Le service est gratuit pour les utilisateurs. Les boutiques versent une commission sur les ventes issues d’un lien Wax ; elle alimente la réserve et finance les versements. Le coût mesuré des versements représente environ un millième du prix : c’est le montant que la commission doit couvrir.",
      },
      solana: {
        title: "Construit sur Solana",
        body: "Le programme Anchor fonctionne sur devnet. L’agent inscrit des prix signés sur la chaîne ; lorsque deux prix plus bas espacés d’au moins 24 heures y figurent, le programme verse directement les USDC de la réserve au portefeuille.",
        program: "Programme",
        explorer: "Voir dans l’explorateur",
      },
    },
    join: {
      title: "Restez informé",
      body: "Soyez parmi les premiers informés du lancement de Wax dans de vraies boutiques.",
    },
    footer: { made: "Protection de prix propulsée par Wax.", code: "Code source" },
    waitlist: {
      emailLabel: "Adresse e-mail",
      placeholder: "vous@exemple.com",
      join: "Rejoindre la liste d’attente",
      joining: "Inscription…",
      consent: "Votre adresse e-mail ne servira qu’à vous informer du lancement de Wax. Vous pouvez nous demander de la supprimer à tout moment.",
      done: "Vous êtes inscrit. Nous vous écrirons au lancement de Wax.",
      errors: {
        invalid_request: "Requête invalide.",
        invalid_email: "Saisissez une adresse e-mail valide.",
        consent_required: "Cochez la case pour continuer.",
        not_open: "La liste d’attente n’est pas encore ouverte. Réessayez bientôt.",
        rate_limited: "Trop de tentatives. Réessayez plus tard.",
        server_error: "Une erreur est survenue. Réessayez.",
        offline: "Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.",
      } satisfies Record<WaitlistError, string>,
    },
  },
  en: {
    switchLabel: "Language",
    nav: { label: "Page", how: "How it works", try: "Try it", numbers: "Numbers", about: "About Wax" },
    hero: {
      title: "Price dropped? Get the diff.",
      lead: "Bought something and then the price fell? Wax watches the price for 30 days and pays the difference to your wallet in USDC on Solana. You don’t have to do a thing.",
      tryDemo: "Try the demo store",
      openApp: "Open the dashboard",
      devnet: "Running on Solana devnet with test USDC for now.",
      receipt: {
        paid: "You paid",
        lowest: "Lowest price",
        diff: "Difference",
        usdc: (usdc: string) => `≈ ${usdc} to your wallet`,
        caption: "Example: headphones that got cheaper within 30 days.",
      },
    },
    how: {
      title: "How it works",
      steps: [
        {
          title: "Buy as usual",
          body: "Shop with the Wax extension on and click “Protect” on the order page. The agent checks the price at the store and writes the protection to Solana.",
        },
        {
          title: "We watch for 30 days",
          body: "If the price drops and stays down for at least 24 hours, you get the difference. Night-time dips that last a few hours don’t count.",
        },
        {
          title: "The difference lands in your wallet",
          body: "The difference is converted to USDC at a fixed 1 USD to 1 USDC ratio and sent to your wallet. Up to 5 USDC per purchase.",
        },
      ],
      chart: {
        label: "A 30-day price chart: a night-time dip of a few hours isn’t paid, a drop that lasts 24 hours is.",
        paid: "What you paid",
        shortDip: "A few hours: not paid",
        held: "24 hours",
        payout: "Paid",
        start: "Bought",
        end: "Day 30",
      },
      why: {
        title: "Why 24 hours?",
        body: "The price must remain lower for at least 24 hours before a payout can happen. This avoids treating temporary fluctuations as lasting discounts.",
      },
    },
    video: {
      title: "Watch the demo",
      soon: "The demo video will be available soon.",
      frameTitle: "Wax demo video",
    },
    tryIt: {
      title: "Try it yourself",
      demo: {
        name: "Demo store",
        body: "Works like a real shop. When the admin lowers a price, the discount shows on the page and the protection kicks in.",
        link: "Open the demo store",
      },
      extension: {
        name: "Chrome extension",
        body: "Not on the Chrome Web Store yet. Download the code, turn on Developer mode at chrome://extensions, click “Load unpacked” and pick the “extension” folder.",
        link: "Install steps",
      },
      app: {
        name: "Dashboard",
        body: "Your protected purchases, price charts, drop progress and payouts. For payouts, connect Phantom or open a new wallet with Google or email.",
        link: "Open the dashboard",
      },
      pool: {
        name: "Pool",
        body: "Reserves, rules and every protection on-chain, live from devnet.",
        link: "See the pool",
      },
    },
    numbers: {
      title: "Numbers",
      dataTitle: "Payout rules",
      data: [
        ["Monitoring period", "30 days"],
        ["Minimum drop duration", "24 hours"],
        ["Cap per purchase", "5 USDC"],
        ["Conversion", "1 USD = 1 USDC"],
      ],
      dataNote: "Prices are stored as integer USD cents. Conversion to micro-USDC uses a fixed ratio.",
      liveTitle: "The pool, right now",
      live: {
        reserves: "Reserves",
        active: "Active protections",
        paid: "Paid out",
        testers: "Testers",
      },
      liveNote: "Read from Solana devnet.",
      poolLink: "Pool details",
    },
    about: {
      title: "About Wax",
      model: {
        title: "Business model",
        body: "Free for users. Stores pay a commission on sales that come through a Wax link; it goes into the pool and covers the payouts. The payout cost we measured is about a tenth of a percent of the price: that’s what the commission has to cover.",
      },
      solana: {
        title: "Built on Solana",
        body: "An Anchor program on devnet. The agent writes signed prices on-chain; when two lower prices at least 24 hours apart are on-chain, the program pays USDC from the pool straight to the wallet.",
        program: "Program",
        explorer: "View on Explorer",
      },
    },
    join: {
      title: "Stay in the loop",
      body: "Be the first to hear when Wax opens on real stores.",
    },
    footer: { made: "Price protection powered by Wax.", code: "Source code" },
    waitlist: {
      emailLabel: "Email address",
      placeholder: "you@example.com",
      join: "Join the waitlist",
      joining: "Joining…",
      consent: "We only use your email to tell you when Wax launches. You can ask us to delete it anytime.",
      done: "You’re on the list. We’ll email you when Wax opens.",
      errors: {
        invalid_request: "Invalid request.",
        invalid_email: "Please enter a valid email address.",
        consent_required: "Please tick the box to continue.",
        not_open: "The waitlist isn’t open yet. Please try again soon.",
        rate_limited: "Too many attempts. Please try again later.",
        server_error: "Something went wrong. Please try again.",
        offline: "Couldn’t reach the server. Check your connection and try again.",
      } satisfies Record<WaitlistError, string>,
    },
  },
} as const;

export type Copy = (typeof copy)[Lang];
