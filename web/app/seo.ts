// Page titles and descriptions for search and link previews in French and English.
import type { Metadata } from "next";
import type { Lang } from "./i18n-copy";

/** Absolute base for link-preview URLs. Vercel sets VERCEL_PROJECT_PRODUCTION_URL. */
export const SITE_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

const pages = {
  fr: {
    home: {
      title: "Wax – Ne paie plus jamais trop cher",
      description:
        "Achète en ligne comme d’habitude. Si le prix baisse dans les 30 jours, Wax te rend la différence, jusqu’à 5 $.",
    },
    app: {
      title: "Tableau de bord — Wax",
      description: "Vos achats protégés, leurs graphiques de prix et les versements estimés.",
    },
    pool: {
      title: "Réserve — Wax",
      description:
        "La réserve qui finance les versements : réserves, limites, règles et protections récentes, en direct sur Solana devnet.",
    },
  },
  en: {
    home: {
      title: "Wax – Never overpay again",
      description:
        "Buy online as usual. If the price drops within 30 days, Wax pays you back the difference, up to $5.",
    },
    app: {
      title: "Dashboard — Wax",
      description: "Your protected purchases, with price charts and estimated payouts.",
    },
    pool: {
      title: "Pool — Wax",
      description:
        "The pool payouts come from: reserves, the protection limit, the rules and recent protections, live from Solana devnet.",
    },
  },
};

export const keywords =
  "price drop protection, price tracking, refund protection, protection contre les baisses de prix, suivi des prix, remboursement de la différence";

// The preview image from app/opengraph-image.tsx, named explicitly: a page's own
// openGraph settings would otherwise drop the image the root adds.
const PREVIEW_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Wax: Never overpay again. / Ne paie plus jamais trop cher.",
};

/** Title, description and link-preview text for one page. */
export function pageMetadata(page: keyof (typeof pages)["fr"], lang: Lang): Metadata {
  const { title, description } = pages[lang][page];
  const path = page === "home" ? "/" : `/${page}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: "Wax",
      locale: lang === "fr" ? "fr_FR" : "en_GB",
      type: "website",
      images: [PREVIEW_IMAGE],
    },
    twitter: { card: "summary_large_image", title, description, images: [PREVIEW_IMAGE.url] },
  };
}