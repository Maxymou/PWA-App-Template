type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};
const toHex = (rgb: Rgb) => `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;

const luminance = (hex: string) => {
  const [r, g, b] = toRgb(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Rapport de contraste WCAG, de 1 à 21. */
export const contrast = (first: string, second: string) => {
  const [a, b] = [luminance(first), luminance(second)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

const mix = (color: string, target: string, amount: number) => {
  const to = toRgb(target);
  return toHex(toRgb(color).map((channel, index) => channel + ((to[index] ?? 0) - channel) * amount) as Rgb);
};

/** Rapproche la couleur du noir ou du blanc jusqu'au contraste demandé sur ce fond. */
const ensureContrast = (color: string, background: string, minimum: number) => {
  const target = luminance(background) > 0.18 ? '#000000' : '#ffffff';
  for (let amount = 0; amount <= 1; amount += 0.04) {
    const candidate = mix(color, target, amount);
    if (contrast(candidate, background) >= minimum) return candidate;
  }
  return target;
};

/**
 * Dérive d'une couleur choisie librement des variantes toujours lisibles (WCAG AA).
 * `surface` est le fond le plus défavorable sur lequel l'accent est utilisé comme texte.
 */
export function accentPalette(primary: string, surface: string) {
  const solid = ensureContrast(primary, surface, 3);
  return {
    solid,
    onSolid: contrast(solid, '#ffffff') >= 4.5 ? '#ffffff' : contrast(solid, '#101312') >= 4.5 ? '#101312' : '#000000',
    text: ensureContrast(primary, surface, 4.6),
  };
}
