import PollarProviders from "./PollarWallet";
import WalletProviders from "./WalletProviders";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WalletProviders>
      <PollarProviders>{children}</PollarProviders>
    </WalletProviders>
  );
}
