// Decorative background: faint "+/-" money diffs drifting upward.
// Rendered on the server with a fixed seed, so it ships no client JS
// and the markup is identical on every build.

const CURRENCIES = ["$", "€", "£", "₦", "₵"];
const COUNT = 28;

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261113);

const items = Array.from({ length: COUNT }, () => {
  const up = rand() > 0.45;
  const currency = CURRENCIES[Math.floor(rand() * CURRENCIES.length)];
  const amount = (rand() * 480 + 1).toFixed(2);
  const duration = 16 + rand() * 18;
  return {
    up,
    label: `${up ? "+" : "−"}${currency}${amount}`,
    left: (rand() * 92).toFixed(1),
    y: (rand() * 95).toFixed(1),
    size: (0.8 + rand() * 0.7).toFixed(2),
    duration: duration.toFixed(1),
    delay: (-rand() * duration).toFixed(1),
  };
});

export default function MoneyBackground() {
  return (
    <div className="money-bg" aria-hidden="true">
      {items.map((item, i) => (
        <span
          key={i}
          className={item.up ? "up" : "down"}
          style={
            {
              "--size": item.size,
              animationDuration: `${item.duration}s`,
              animationDelay: `${item.delay}s`,
              "--x": `${item.left}%`,
              "--y": `${item.y}%`,
            } as React.CSSProperties
          }
        >
          {item.label}
        </span>
      ))}
    </div>
  );
}
