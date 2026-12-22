// Hex colour maths shared by the renderer and the AI clamps.
type Rgb = [number, number, number];

export const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c);

const toRgb = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;

export function mix(a: string, b: string, t: number): string {
  const x = toRgb(a), y = toRgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(c: string): number {
  const [r, g, b] = toRgb(c).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const MAX_BG_LUMINANCE = 0.035;
const MIN_CONTRAST = 5;

/** Darkens the background and lifts the accent until text on it is always readable. */
export function safePalette(accent: string, bg: string): { accent: string; bg: string } {
  let safeBg = isHex(bg) ? bg.toLowerCase() : '#1f2233';
  let safeAccent = isHex(accent) ? accent.toLowerCase() : '#ffd27a';
  while (luminance(safeBg) > MAX_BG_LUMINANCE) safeBg = mix(safeBg, '#0a0a14', 0.15);
  while (contrast(safeAccent, safeBg) < MIN_CONTRAST) safeAccent = mix(safeAccent, '#ffffff', 0.1);
  return { accent: safeAccent, bg: safeBg };
}
