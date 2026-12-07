# Wax frontend brief / Brief frontend Wax

Last updated / Mis à jour : 2026-12-07. Written in English; the French copy deck is in section 7.

Scope: look, components, copy and documentation of `web/`, `demo-store/` and `extension/`. Out of scope: API, database, Solana program, price agent, secrets, deployment, money contract and routes. Money stays in USD cents and micro-USDC.

## 1. Product in one paragraph

Wax refunds shoppers automatically when a product's price drops within 30 days after they bought it (up to $5 per purchase today). Free for the shopper: stores pay a commission. Today everything runs on a test network with test dollars (USDC): **no real money**. Audience: young, mobile-first shoppers in West Africa, French and English speaking, not crypto experts. Tagline: *Never overpay again.* / *Ne paie plus jamais trop cher.*

## 2. Surfaces and pages

| Surface | Route / screen | Look |
|---|---|---|
| `web/` | `/` landing | Ink background, always. Glass cards, blue actions |
| `web/` | `/app` dashboard | Light, always, over a pale aurora. Frosted-glass purchase cards |
| `web/` | `/pool` | Ink background, dark-glass tiles |
| `web/` | `/design` | Preview with **sample data**, light. Not indexed, not linked |
| `demo-store/` | `/`, `/products/[slug]`, `/orders/[orderNo]`, `/admin` | A fictional third-party shop: its own **orange** identity on purpose. Only the top banner carries a Wax touch (mint dot) |
| `extension/` | Popup (signed out / in) and the order-page card | Ink with blue glow; the card is dark glass |

Not built (the first brief listed them; building them changes the user journeys and needs validation): `/how-it-works` (the landing has a "How it works" section instead), `/sign-in` (sign-in lives inside `/app`), `/legal/terms`, `/legal/privacy` (legal text must come from a lawyer), `/app/purchases/[id]`.

## 3. Design tokens ("Pacifique")

| Token | Value | Use |
|---|---|---|
| ink | `#0D1117` | Backgrounds, text on light |
| ink-2 | `#111827` | Raised surface on ink |
| blue | `#2F6BFF` | Actions (white text: 4.5:1) |
| blue-hover | `#2257E6` | Hover (white text: 5.9:1) |
| blue-light | `#7AA2FF` | Focus ring and links on ink (7.6:1) |
| mint | `#25D0A0` | Money received, success. Ink text on mint: 9.6:1 |
| slate | `#94A3B8` | Quiet text **on dark only** (7.4:1 on ink) |
| slate-dark | `#475569` | Secondary text on light (7.6:1) |
| mist / rule | `#F4F6FA` / `#E2E8F0` | Light surfaces and lines |

Rules: blue = actions, mint = money received. **Never** mint or slate as text on white. Blue on ink is only for large elements (4.2:1). Radius 12 px (cards up to 24). Spacing 4/8/12/16/24/32. Body 16 px, line-height 1.6. Font: Inter on the web (variable), system font in the extension (nothing to bundle). Tokens are CSS variables in `web/app/brand.css`; the old names (`--navy`, `--yellow`, `--accent`) are remapped there so older rules follow.

## 4. Visual recipes

- **Wordmark:** lowercase "wax" in extra-bold with a mint dot (the falling price). The dot is decorative.
- **Glass card (landing):** translucent white gradient, `backdrop-filter: blur(18px) saturate(160%)`, 1 px gradient edge (bright top-left, mint bottom-right, drawn with a mask), inner top highlight. Soft colour blobs behind give it something to refract. On "How it works": a glowing timeline with a travelling pulse, a spotlight that follows the pointer, and a rise-in on scroll (Chrome/Edge).
- **Glass on light (`/app`):** white-to-transparent gradient over a pale blue/mint aurora; shadow `0 14px 34px -16px rgba(13,17,23,.25)`.
- **Gem tile:** the "difference" result is a mint gradient tile (`#7bf2d0 → #25d0a0 → #14ab83`) with ink text.
- **Status chips** (pill, dark text on a pastel):

| Status | EN | FR | Colours |
|---|---|---|---|
| active | Protected | Protégé | `#DBE6FF` on ink |
| confirming | Price dropped, confirming | Baisse vue, en confirmation | `#FDECCB` on `#5B3A00` |
| paid | Paid back | Remboursé | `#C9F4E7` on ink |
| expired | Expired | Terminé | `#E2E8F0` on `#475569` |
| rejected | Not eligible | Non éligible | `#E2E8F0` on `#475569` |

- **Focus:** 2 px blue ring (`blue-light` on ink), never removed.
- **Motion:** every animation stops under `prefers-reduced-motion`; glass falls back to a solid colour without `backdrop-filter`.

## 5. Money

Amounts are integers (USD cents; micro-USDC for the chain), never floats. Display with `formatUsdCents` and `formatUsdc` (`web/lib/money.ts`): `$5.00` in English, `5,00 $` in French; 1 USDC = $1. Example amounts: landing `$200.00 → $190.00` (refund `$5.00`, the cap); dashboard sample `$500.00 → $450.00` (difference `$50.00`, refund estimate `$5.00`). Always say "up to $5", never promise the full difference.

## 6. Accessibility and performance

Targets: WCAG 2.2 AA, 44 px touch targets, keyboard navigation, mobile first at 360 px, Lighthouse mobile ≥ 90, first JavaScript under 150 KB gzipped.

Verified: colour contrast numbers (computed), unit tests (`web` 61, `extension` 25), TypeScript and production builds. **Not yet verified:** Lighthouse scores, screen-reader passes, real low-end phones. Glass effects (`backdrop-filter`) cost GPU time: test on an entry-level Android phone before a public beta.

## 7. Copy deck and tone

Where text lives: `web/app/i18n-copy.ts` (landing), `web/app/app/copy.ts` (dashboard), `web/app/pool/copy.ts` (pool), `demo-store/lib/i18n-copy.ts`, `extension/lib/i18n.js`. Every key exists in both languages (tests check the extension; TypeScript checks the web).

Tone: short, direct, no jargon. French uses **tu** in the product and **vous** in legal pages and support. Never mix two languages on one page.

| Avoid | EN | FR |
|---|---|---|
| attestation | price proof | preuve de prix |
| policy | protection | protection |
| pool | the Wax pool | la cagnotte Wax |
| USDC on devnet | test dollars (not real money yet) | dollars de test (pas encore de l'argent réel) |
| the agent signs | we check the price ourselves | nous vérifions nous-mêmes le prix |

Headline strings: `Never overpay again.` / `Ne paie plus jamais trop cher.` · `Beta: test dollars, no real money yet.` / `Bêta : dollars de test, pas encore d'argent réel.` · `The drop must last at least 24 hours before we pay.` / `La baisse doit durer au moins 24 heures avant que nous payions.`

## 8. Data contract

Unchanged: see `docs/INTERFACES.md`. The frontend reads money as integers and formats it; it never changes routes or response shapes.

## 9. Decisions taken

1. Landing and `/pool` are always on ink; `/app` is always light (the first version followed the system theme).
2. The demo store keeps its orange identity (it plays a third-party shop); contrast was fixed (`#CF4309`, 4.7:1 with white text).
3. No "Protect my purchase" button on the landing: protection only works on the demo store, so the button reads "Try the demo store".
4. The extension has no bundled font any more (system font): `extension/fonts/` is unused.
5. Removed leftovers of the first project: Istanbul time zone (now UTC), Turkish URL parameter `kategori` (now `category`, the old name still works), `₺` symbol.
6. Added `/design` so the interface can be reviewed (and shown) without backend or blockchain. It is labelled as sample data and kept out of search results.

## 10. Open questions

- Repository URL, demo video and X account in `web/app/home-config.ts` (the X link is hidden until set).
- `docs/images/*.png` still show the first brand: capture new screenshots.
- The status "Checking" is grey on the web but amber in the extension popup: pick one.
- Extension notification titles still say "USDC" (`extension/background.js` and a test): switch to dollars?
- Extension `manifest.json` lists the demo and site URLs twice (harmless), and its description still mentions USDC.
- Deploy the Wax program under its own id and set `NEXT_PUBLIC_PROGRAM_ID` (without it `/pool` stays in its error state).
- Pages from the first brief that were not built (section 2) need a go-ahead.