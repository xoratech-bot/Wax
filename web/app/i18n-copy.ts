// Front-page copy in English and French; the language switch saves its choice in the `lang` cookie.

export type Lang = "fr" | "en";
export const LANG_COOKIE = "lang";

export type WaitlistError = "invalid_request" | "invalid_email" | "consent_required" | "not_open" | "rate_limited" | "server_error" | "offline";

export function resolveLang(saved: string | undefined, accept: string): Lang {
  if (saved === "fr" || saved === "en") return saved;
  return /^\s*fr\b/i.test(accept) ? "fr" : "en";
}

export const copy = {
  en: {
    switchLabel: "Language",
    nav: { label: "Page", how: "How it works", try: "Try it", numbers: "Numbers", about: "About" },
    hero: {
      title: "Never overpay again.",
      lead: "Buy online as usual. If the price drops within 30 days, Wax pays you back the difference, up to $5. It’s free for you.",
      tryDemo: "Try the demo store",
      openApp: "Open my dashboard",
      devnet: "Beta: test dollars, no real money yet.",
      receipt: {
        paid: "You paid",
        lowest: "Lowest price since",
        diff: "Difference",
        back: (amount: string) => `Wax pays you back ${amount}`,
        caption: "Example: a phone that gets cheaper within 30 days. Up to $5 back per purchase.",
      },
    },
    how: {
      title: "How it works",
      steps: [
        {
          title: "Buy as usual",
          body: "Shop online, then tap “Protect” on the order page (with the Wax extension for now). We check the price at the store and protect your purchase for 30 days.",
        },
        {
          title: "We watch the price",
          body: "If the price drops and stays down for at least 24 hours, you’re owed the difference. A dip of a few hours at night doesn’t count.",
        },
        {
          title: "The difference comes back to you",
          body: "Wax sends you the difference in test dollars (USDC), up to $5 per purchase. Real money comes later, once everything has been checked.",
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
        title: "The 24-hour rule",
        body: "The drop must last at least 24 hours before we pay. This avoids flash prices and display mistakes.",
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
        body: "A pretend shop that works like a real one. When the admin lowers a price, the discount shows on the page and your protection reacts.",
        link: "Open the demo store",
      },
      extension: {
        name: "Chrome extension",
        body: "Not on the Chrome Web Store yet. Download the code, turn on Developer mode at chrome://extensions, click “Load unpacked” and pick the “extension” folder.",
        link: "Install steps",
      },
      app: {
        name: "Dashboard",
        body: "Your protected purchases, price charts, how far each drop has got and your refunds. To receive refunds, connect a wallet or create one with Google or email.",
        link: "Open my dashboard",
      },
      pool: {
        name: "The Wax pool",
        body: "The shared reserve that pays refunds: its balance, its rules and every protection, public and live on the test network.",
        link: "See the Wax pool",
      },
    },
    numbers: {
      title: "Numbers",
      dataTitle: "Refund rules",
      data: [
        ["Price watched for", "30 days"],
        ["The drop must last", "24 hours"],
        ["Cap per purchase", "$5.00"],
        ["Test dollars", "1 USDC = $1"],
      ],
      dataNote: "Amounts are shown in US dollars. For now they are test dollars with no real value.",
      liveTitle: "The Wax pool, live",
      live: {
        reserves: "Reserves",
        active: "Active protections",
        paid: "Paid out",
        testers: "Testers",
      },
      liveNote: "Read from the Solana test network.",
      poolLink: "Pool details",
    },
    about: {
      title: "About Wax",
      model: {
        title: "Who pays?",
        body: "Wax is free for you. Stores pay a commission when we bring them a buyer, and part of it feeds the Wax pool that pays refunds. In this beta the commissions are simulated; we still have to measure the real costs on real stores.",
      },
      solana: {
        title: "Public and checkable",
        body: "The payout rules and the pool live in a public program on Solana (a test network for now), so anyone can check them. Our price checker signs each price proof; when two lower prices at least 24 hours apart are recorded, the program pays the refund by itself.",
        program: "Program",
        explorer: "View on Explorer",
      },
    },
    join: {
      title: "Stay in the loop",
      body: "Be the first to hear when Wax opens on real stores.",
    },
    footer: { made: "Wax · Never overpay again.", code: "Source code" },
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
        server_error: "Something went wrong. Try again in a moment.",
        offline: "Couldn’t reach the server. Check your connection and try again.",
      } satisfies Record<WaitlistError, string>,
    },
  },
  fr: {
    switchLabel: "Langue",
    nav: { label: "Page", how: "Comment ça marche", try: "Essayer", numbers: "Chiffres", about: "À propos" },
    hero: {
      title: "Ne paie plus jamais trop cher.",
      lead: "Achète en ligne comme d’habitude. Si le prix baisse dans les 30 jours, Wax te rend la différence, jusqu’à 5 $. C’est gratuit pour toi.",
      tryDemo: "Essayer la boutique démo",
      openApp: "Ouvrir mon tableau de bord",
      devnet: "Bêta : dollars de test, pas encore d’argent réel.",
      receipt: {
        paid: "Tu as payé",
        lowest: "Prix le plus bas depuis",
        diff: "Différence",
        back: (amount: string) => `Wax te rend ${amount}`,
        caption: "Exemple : un téléphone dont le prix baisse en 30 jours. Jusqu’à 5 $ rendus par achat.",
      },
    },
    how: {
      title: "Comment ça marche",
      steps: [
        {
          title: "Achète comme d’habitude",
          body: "Achète en ligne, puis touche « Protéger » sur la page de commande (avec l’extension Wax pour l’instant). Nous vérifions le prix en boutique et protégeons ton achat pendant 30 jours.",
        },
        {
          title: "Nous surveillons le prix",
          body: "Si le prix baisse et reste bas au moins 24 heures, la différence t’est due. Une baisse de quelques heures la nuit ne compte pas.",
        },
        {
          title: "La différence te revient",
          body: "Wax t’envoie la différence en dollars de test (USDC), jusqu’à 5 $ par achat. L’argent réel viendra plus tard, une fois tout vérifié.",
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
        title: "La règle des 24 heures",
        body: "La baisse doit durer au moins 24 heures avant que nous payions. Cela évite les prix éclair et les erreurs d’affichage.",
      },
    },
    video: {
      title: "Voir la démo",
      soon: "La vidéo de démonstration sera bientôt disponible.",
      frameTitle: "Vidéo de démonstration Wax",
    },
    tryIt: {
      title: "Essaie par toi-même",
      demo: {
        name: "Boutique démo",
        body: "Une fausse boutique qui fonctionne comme une vraie. Quand l’administrateur baisse un prix, la réduction s’affiche sur la page et ta protection réagit.",
        link: "Ouvrir la boutique démo",
      },
      extension: {
        name: "Extension Chrome",
        body: "Pas encore disponible sur le Chrome Web Store. Télécharge le code, active le mode développeur sur chrome://extensions, clique sur « Charger l’extension non empaquetée » et choisis le dossier « extension ».",
        link: "Étapes d’installation",
      },
      app: {
        name: "Tableau de bord",
        body: "Tes achats protégés, leurs graphiques de prix, l’avancement de chaque baisse et tes remboursements. Pour les recevoir, connecte un portefeuille ou crée-en un avec Google ou ton e-mail.",
        link: "Ouvrir mon tableau de bord",
      },
      pool: {
        name: "La cagnotte Wax",
        body: "La réserve commune qui paie les remboursements : son solde, ses règles et chaque protection, publics et en direct sur le réseau d’essai.",
        link: "Voir la cagnotte Wax",
      },
    },
    numbers: {
      title: "Chiffres",
      dataTitle: "Règles de remboursement",
      data: [
        ["Prix surveillé pendant", "30 jours"],
        ["La baisse doit durer", "24 heures"],
        ["Plafond par achat", "5,00 $"],
        ["Dollars de test", "1 USDC = 1 $"],
      ],
      dataNote: "Les montants sont affichés en dollars américains. Pour l’instant, ce sont des dollars de test sans valeur réelle.",
      liveTitle: "La cagnotte Wax, en direct",
      live: {
        reserves: "Réserves",
        active: "Protections actives",
        paid: "Total versé",
        testers: "Testeurs",
      },
      liveNote: "Données lues sur le réseau d’essai Solana.",
      poolLink: "Détails de la cagnotte",
    },
    about: {
      title: "À propos de Wax",
      model: {
        title: "Qui paie ?",
        body: "Wax est gratuit pour toi. Les boutiques versent une commission quand nous leur amenons un acheteur, et une partie alimente la cagnotte Wax qui paie les remboursements. Dans cette bêta, les commissions sont simulées ; il reste à mesurer les coûts réels sur de vraies boutiques.",
      },
      solana: {
        title: "Public et vérifiable",
        body: "Les règles de paiement et la cagnotte vivent dans un programme public sur Solana (un réseau d’essai pour l’instant), donc chacun peut les vérifier. Notre vérificateur de prix signe chaque preuve de prix ; quand deux prix plus bas, espacés d’au moins 24 heures, sont enregistrés, le programme paie le remboursement tout seul.",
        program: "Programme",
        explorer: "Voir dans l’explorateur",
      },
    },
    join: {
      title: "Reste informé",
      body: "Sois parmi les premiers prévenus quand Wax ouvrira dans de vraies boutiques.",
    },
    footer: { made: "Wax · Ne paie plus jamais trop cher.", code: "Code source" },
    waitlist: {
      emailLabel: "Adresse e-mail",
      placeholder: "toi@exemple.com",
      join: "Rejoindre la liste d’attente",
      joining: "Inscription…",
      consent: "Ton adresse e-mail sert uniquement à t’annoncer le lancement de Wax. Tu peux nous demander de la supprimer à tout moment.",
      done: "Tu es inscrit. Nous t’écrirons au lancement de Wax.",
      errors: {
        invalid_request: "Requête invalide.",
        invalid_email: "Saisis une adresse e-mail valide.",
        consent_required: "Coche la case pour continuer.",
        not_open: "La liste d’attente n’est pas encore ouverte. Réessaie bientôt.",
        rate_limited: "Trop de tentatives. Réessaie plus tard.",
        server_error: "Un problème est survenu. Réessaie dans un instant.",
        offline: "Impossible de joindre le serveur. Vérifie ta connexion et réessaie.",
      } satisfies Record<WaitlistError, string>,
    },
  },
} as const;

export type Copy = (typeof copy)[Lang];