function parseHex(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (clean.length !== 6) return [139, 92, 246];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return [139, 92, 246];
  return [r, g, b];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function channelLum(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * channelLum(r) + 0.7152 * channelLum(g) + 0.0722 * channelLum(b);
}

/**
 * WCAG 2.1 contrast ratio between two opaque hex colors (1 .. 21).
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

/**
 * Mixes a foreground hex with an opaque background hex using given alpha [0..1]
 * to simulate translucent pill backgrounds cleanly for contrast checking.
 */
export function blendOnSurface(fgHex: string, bgHex: string, alpha: number): string {
  const [fr, fg, fb] = parseHex(fgHex);
  const [br, bg, bb] = parseHex(bgHex);
  return toHex(
    fr * alpha + br * (1 - alpha),
    fg * alpha + bg * (1 - alpha),
    fb * alpha + bb * (1 - alpha)
  );
}

/**
 * Adjusts foreground color lightness step-by-step until it achieves >= minRatio
 * (default 4.5 WCAG AA) against the target surface background.
 */
export function ensureAccessibleColor(
  fgHex: string,
  surfaceHex: string,
  minRatio = 4.5
): string {
  if (contrastRatio(fgHex, surfaceHex) >= minRatio) {
    return fgHex;
  }

  const surfaceLum = relativeLuminance(surfaceHex);
  const target: [number, number, number] = surfaceLum < 0.5 ? [255, 255, 255] : [12, 12, 16];
  const base = parseHex(fgHex);

  for (let step = 1; step <= 20; step += 1) {
    const t = step / 20;
    const candidate = toHex(
      base[0] + (target[0] - base[0]) * t,
      base[1] + (target[1] - base[1]) * t,
      base[2] + (target[2] - base[2]) * t
    );
    if (contrastRatio(candidate, surfaceHex) >= minRatio) {
      return candidate;
    }
  }

  return surfaceLum < 0.5 ? '#fafafa' : '#09090b';
}
