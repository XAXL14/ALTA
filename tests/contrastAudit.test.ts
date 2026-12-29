import { describe, expect, it } from 'vitest';
import { blendOnSurface, contrastRatio, ensureAccessibleColor } from '@/utils/contrastAudit';

describe('WCAG 2.1 Contrast Audit (>= 4.5:1) — ALTA v3.0 Obsidian Native Craft', () => {
  const DARK_SURFACES = ['#07080A', '#0B0C10', '#12141A', '#1A1D26'];
  const LIGHT_SURFACES = ['#F6F7F9', '#FFFFFF', '#F1F3F7'];

  it('ensures primary, muted, category, accent, and circadian tokens achieve >= 4.5:1', () => {
    const samplePalette = ['#3B82F6', '#60A5FA', '#22C55E', '#F59E0B', '#FB7185', '#38BDF8', '#f472b6', '#94a3b8'];

    const darkTextTokens = ['#F5F7FA', '#CBD2DF', '#9AA3B2', '#808B9E'];
    const darkCircadianInks = ['#FBBF24', '#60A5FA', '#FB7185', '#93C5FD'];

    for (const bg of DARK_SURFACES) {
      for (const fg of samplePalette) {
        const pillBg = blendOnSurface(fg, bg, 0.16);
        const accessible = ensureAccessibleColor(fg, pillBg, 4.5);
        expect(contrastRatio(accessible, pillBg)).toBeGreaterThanOrEqual(4.5);
      }
      for (const txt of darkTextTokens) {
        expect(contrastRatio(txt, bg)).toBeGreaterThanOrEqual(4.5);
      }
      for (const circ of darkCircadianInks) {
        expect(contrastRatio(circ, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }

    const lightTextTokens = ['#0F172A', '#334155', '#475569'];
    const lightCircadianInks = ['#B45309', '#1D4ED8', '#BE123C', '#334155'];

    for (const bg of LIGHT_SURFACES) {
      for (const fg of samplePalette) {
        const pillBg = blendOnSurface(fg, bg, 0.12);
        const accessible = ensureAccessibleColor(fg, pillBg, 4.5);
        expect(contrastRatio(accessible, pillBg)).toBeGreaterThanOrEqual(4.5);
      }
      for (const txt of lightTextTokens) {
        expect(contrastRatio(txt, bg)).toBeGreaterThanOrEqual(4.5);
      }
      for (const circ of lightCircadianInks) {
        expect(contrastRatio(circ, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }

    // Accent solid buttons with white text
    const solidButtonBgs = ['#2563EB', '#475569', '#047857', '#1D4ED8', '#334155'];
    for (const btnBg of solidButtonBgs) {
      expect(contrastRatio('#FFFFFF', btnBg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
