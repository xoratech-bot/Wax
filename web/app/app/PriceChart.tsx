"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { PricePoint } from "@/lib/items";
import { formatDate, formatUsdCents } from "@/lib/money";
import type { Lang } from "../i18n-copy";
import type { DashCopy } from "./copy";

const H = 150;
const PAD_Y = 18;
const DAY = 86_400_000;

/**
 * The price over the 30-day protection window, drawn on the ledger grid.
 * Dashed yellow: what you paid. Hatched yellow: the gap below it, which Wax pays back.
 * Each drop gets the brand's dropped triangle.
 */
export default function PriceChart({
  prices,
  purchasePrice,
  lowest,
  purchasedAt,
  expiresAt,
  lang,
  t,
}: {
  prices: PricePoint[];
  purchasePrice: number;
  /** Lowest price since purchase (lowestPrice in lib/items.ts). */
  lowest: number;
  purchasedAt: string;
  expiresAt: string | null;
  lang: Lang;
  t: DashCopy;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);

  // Draw in real pixels so the hatching and triangles keep their shape at every width.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const start = Date.parse(purchasedAt);
  const end = expiresAt ? Date.parse(expiresAt) : start + 30 * DAY;
  const now = Math.min(Math.max(Date.now(), start), end);
  const nowPct = ((now - start) / (end - start)) * 100;

  const values = [...prices.map((p) => p.price), purchasePrice];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || hi * 0.1 || 1;
  const min = lo - span * 0.2;
  const max = hi + span * 0.2;

  const r = (n: number) => Math.round(n * 10) / 10;
  const x = (ms: number) => r(((Math.min(Math.max(ms, start), end) - start) / (end - start)) * w);
  const y = (v: number) => r(PAD_Y + (1 - (v - min) / (max - min)) * (H - 2 * PAD_Y));

  const yPaid = y(purchasePrice);

  const firstX = prices.length ? x(Date.parse(prices[0].at)) : 0;
  let line = "";
  const drops: { x: number; y: number }[] = [];
  prices.forEach((p, i) => {
    const px = x(Date.parse(p.at));
    const py = y(p.price);
    // The first reading may be after the purchase when older ones were capped away.
    line += i === 0 ? `M${px},${py}` : `H${px}V${py}`;
    if (i > 0 && p.price < prices[i - 1].price) drops.push({ x: px, y: py });
  });
  line += `H${x(now)}`;
  const last = prices.length ? y(prices[prices.length - 1].price) : yPaid;

  // Paid label sits above the dashed line, or below it when the line is near the top.
  const labelBelow = yPaid < 30;

  return (
    <figure className="chart">
      <div
        className="chart-plot"
        ref={box}
        role="img"
        aria-label={t.chartLabel(formatUsdCents(purchasePrice, lang), formatUsdCents(lowest, lang))}
      >
        {w > 0 && (
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
            <defs>
              <pattern
                id={`h${id}`}
                width="7"
                height="7"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect className="chart-hatch" width="2.5" height="7" />
              </pattern>
              <clipPath id={`c${id}`}>
                <rect x={0} y={yPaid} width={w} height={H - yPaid} />
              </clipPath>
            </defs>
            <rect
              className="chart-future"
              x={x(now)}
              y={0}
              width={Math.max(w - x(now), 0)}
              height={H}
            />
            {prices.length > 0 && (
              <path d={`${line}V0H${firstX}Z`} fill={`url(#h${id})`} clipPath={`url(#c${id})`} />
            )}
            <line className="chart-paid" x1={0} x2={w} y1={yPaid} y2={yPaid} />
            {prices.length > 0 && <path className="chart-line" d={line} />}
            {drops.map((d, i) => (
              <polygon
                key={i}
                className="chart-drop"
                points={`${d.x - 5},${d.y - 14} ${d.x + 5},${d.y - 14} ${d.x},${d.y - 6}`}
              />
            ))}
            {prices.length > 0 && <circle className="chart-now" cx={x(now)} cy={last} r={4} />}
          </svg>
        )}
        <span className="chart-paid-label" style={{ top: labelBelow ? yPaid + 6 : yPaid - 22 }}>
          {t.paid} {formatUsdCents(purchasePrice, lang)}
        </span>
      </div>
      <div className="chart-axis" aria-hidden="true">
        <span>
          {t.bought} {formatDate(purchasedAt, lang)}
        </span>
        {/* Only when it has room between the two end labels. */}
        {w > 0 && x(now) > 90 && x(now) < w - 110 && (
          <span className="chart-axis-now" style={{ left: `${nowPct}%` }}>
            {t.today}
          </span>
        )}
        <span>
          {t.ends} {formatDate(new Date(end).toISOString(), lang)}
        </span>
      </div>
    </figure>
  );
}
