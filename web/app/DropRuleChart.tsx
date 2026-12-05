import { useId } from "react";

type Labels = {
  label: string;
  paid: string;
  shortDip: string;
  held: string;
  payout: string;
  start: string;
  end: string;
};

/**
 * The 24-hour rule in one picture, drawn like the dashboard's price charts: the dashed yellow
 * line is what you paid; a short night dip bounces back and isn't paid; a drop that holds for
 * 24 hours is paid (hatched), and the triangle marks the payout.
 */
export default function DropRuleChart({ t }: { t: Labels }) {
  const hatch = `hatch-${useId().replace(/:/g, "")}`;
  // viewBox units. Paid price at y=46, lower price at y=104, 30 days across x=16..388.
  const PAID = 46;
  const LOW = 104;
  const DIP = [118, 136]; // a few hours
  const DROP = 222; // the drop that holds
  const PAY = 282; // DROP + 24 hours

  return (
    <figure className="drop-chart">
      <svg viewBox="0 0 400 176" role="img" aria-label={t.label}>
        <defs>
          <pattern id={hatch} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" className="drop-chart-hatch" />
          </pattern>
        </defs>

        {/* Paid: the gap between what you paid and the lower price, once the drop has held */}
        <rect x={PAY} y={PAID} width={388 - PAY} height={LOW - PAID} fill={`url(#${hatch})`} />

        <line x1="16" y1={PAID} x2="388" y2={PAID} className="drop-chart-paid" />
        <text x="16" y={PAID - 10} className="drop-chart-label">
          {t.paid}
        </text>

        <path
          d={`M16 ${PAID} H${DIP[0]} V${LOW} H${DIP[1]} V${PAID} H${DROP} V${LOW} H388`}
          className="drop-chart-price"
        />

        {/* The short dip */}
        <text x={(DIP[0] + DIP[1]) / 2} y={LOW + 22} textAnchor="middle" className="drop-chart-label">
          {t.shortDip}
        </text>

        {/* 24 hours, then the payout */}
        <path d={`M${DROP} ${LOW + 14} v6 H${PAY} v-6`} className="drop-chart-bracket" />
        <text x={(DROP + PAY) / 2} y={LOW + 36} textAnchor="middle" className="drop-chart-label">
          {t.held}
        </text>
        <path d={`M${PAY - 7} ${PAID - 22} h14 l-7 10 z`} className="drop-chart-tri" />
        <text x={PAY + 12} y={PAID - 12} className="drop-chart-label drop-chart-strong">
          {t.payout}
        </text>

        {/* Axis */}
        <line x1="16" y1="160" x2="388" y2="160" className="drop-chart-axis" />
        <text x="16" y="174" className="drop-chart-label">
          {t.start}
        </text>
        <text x="388" y="174" textAnchor="end" className="drop-chart-label">
          {t.end}
        </text>
      </svg>
    </figure>
  );
}
