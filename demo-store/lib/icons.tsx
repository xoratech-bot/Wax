// Small line icons (24×24, currentColor), so the store doesn't depend on emoji fonts.
type P = { size?: number };
const svg = (size: number, d: React.ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

export const SearchIcon = ({ size = 20 }: P) => svg(size, <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>);
export const TruckIcon = ({ size = 22 }: P) =>
  svg(size, <><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>);
export const ReturnIcon = ({ size = 22 }: P) => svg(size, <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>);
export const ShieldIcon = ({ size = 22 }: P) => svg(size, <><path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z" /><path d="m9 12 2 2 4-4" /></>);
export const BoltIcon = ({ size = 22 }: P) => svg(size, <path d="M13 2 4 14h7l-1 8 9-12h-7z" />);
export const CheckIcon = ({ size = 26 }: P) => svg(size, <path d="m5 12.5 4.5 4.5L19 7.5" />);
