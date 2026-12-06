import { describe, expect, it } from 'vitest';
import {
  getColorPalette,
  PALETTE_NAMES,
  type ColorPalette,
} from '../lib/colorPalette';

describe('ColorPalette system (UI/UX Design)', () => {
  it('exports all palette names including financial themes', () => {
    expect(PALETTE_NAMES).toContain('finance');
    expect(PALETTE_NAMES).toContain('ocean');
    expect(PALETTE_NAMES).toContain('forest');
    expect(PALETTE_NAMES).toContain('sunset');
    expect(PALETTE_NAMES).toContain('midnight');
  });

  it('returns a valid ColorPalette for each named palette', () => {
    for (const name of PALETTE_NAMES) {
      const palette = getColorPalette(name);
      expect(palette).toHaveProperty('primary');
      expect(palette).toHaveProperty('secondary');
      expect(palette).toHaveProperty('accent');
      expect(palette).toHaveProperty('surface');
      expect(palette).toHaveProperty('text');
      expect(palette).toHaveProperty('onSurface');
      // All values must be valid hex colors
      expect(palette.primary).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(palette.secondary).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it('finance palette uses professional financial colors', () => {
    const palette = getColorPalette('finance');
    expect(palette.primary).toBe('#1E3A8A'); // Deep blue
    expect(palette.accent).toBe('#059669'); // Emerald green
    expect(palette.surface).toBe('#F8FAFC'); // Light gray surface
  });

  it('throws for unknown palette name', () => {
    expect(() => getColorPalette('nonexistent' as any)).toThrow(
      /unknown palette/i,
    );
  });

  it('has sufficient contrast between text and surface', () => {
    const palette = getColorPalette('finance');
    // Text should be dark enough on light surface
    const textLuminance = getRelativeLuminance(palette.text);
    const surfaceLuminance = getRelativeLuminance(palette.surface);
    const contrast = (Math.max(textLuminance, surfaceLuminance) + 0.05) /
      (Math.min(textLuminance, surfaceLuminance) + 0.05);
    expect(contrast).toBeGreaterThan(4.5); // WCAG AA
  });
});

function getRelativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const linearize = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}
