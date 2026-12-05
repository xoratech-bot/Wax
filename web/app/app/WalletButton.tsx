"use client";

import dynamic from "next/dynamic";
import type { Lang } from "../i18n-copy";
import { dashCopy } from "./copy";

// The button reads the last-used wallet from localStorage, so rendering it on the
// server causes a hydration mismatch for returning users. Load it in the browser only.
// BaseWalletMultiButton is WalletMultiButton without its fixed English labels.
const BaseButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.BaseWalletMultiButton),
  { ssr: false, loading: () => <span className="wallet-placeholder" /> },
);

export default function WalletButton({ lang }: { lang: Lang }) {
  return <BaseButton labels={dashCopy[lang].walletLabels} />;
}
