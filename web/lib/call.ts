export function formatCallTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return [minutes, seconds % 60].map(part => String(part).padStart(2, "0")).join(":");
}

export function orbScale(volume: number, speaking: boolean) {
  const level = Number.isNaN(volume) ? 0 : Math.max(0, Math.min(1, volume));
  return 1 + level * (speaking ? 0.35 : 0.12);
}

/** "rgb(11, 31, 58)", "#0b1f3a" or "color(srgb 0.04 0.12 0.23)" → [r, g, b] in 0..1. */
export function parseColor(value: string): [number, number, number] | null {
  const text = value.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(text);
  if (hex) return [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16) / 255) as [number, number, number];
  const srgb = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i.exec(text);
  if (srgb) return [Number(srgb[1]), Number(srgb[2]), Number(srgb[3])];
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (rgb) return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
  return null;
}
