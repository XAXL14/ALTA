import { describe, expect, it } from 'vitest';
import { blendOnSurface, contrastRatio, ensureAccessibleColor } from '@/utils/contrastAudit';

describe('WCAG 2.1 Contrast Audit (>= 4.5:1)', () => {
  const DARK_SURFACES = ['#000000', '#111111', '#181818'];
  const LIGHT_SURFACES = ['#ffffff', '#f5f6f8'];

  it('ensures primary, semantic, and category badge colors achieve >= 4.5:1 on all dark and light surfaces', () => {
    const samplePalette = ['#8B5CF6', '#3B82F6', '#22C55E', '#F59E0B', '#FB7185', '#818cf8', '#f472b6', '#94a3b8'];

    for (const bg of DARK_SURFACES) {
      for (const fg of samplePalette) {
        const pillBg = blendOnSurface(fg, bg, 0.16);
        const accessible = ensureAccessibleColor(fg, pillBg, 4.5);
        expect(contrastRatio(accessible, pillBg)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastRatio('#fafafa', bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio('#a1a1aa', bg)).toBeGreaterThanOrEqual(4.5);
    }

    for (const bg of LIGHT_SURFACES) {
      for (const fg of samplePalette) {
        const pillBg = blendOnSurface(fg, bg, 0.12);
        const accessible = ensureAccessibleColor(fg, pillBg, 4.5);
        expect(contrastRatio(accessible, pillBg)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastRatio('#09090b', bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio('#52525b', bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
