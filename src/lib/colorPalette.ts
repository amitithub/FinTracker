/**
 * ColorPalette system for FinTrack UI/UX Design.
 * Provides financial-themed color palettes with accessibility-compliant contrast ratios.
 * All colors use `#AARRGGBB` or `#RRGGBB` hex format with 6-digit shorthand support.
 * Palettes are designed for dark/light mode persistence and color-blind safety.
 */

export type ColorPalette = {
  /** Primary brand color (typically used for headers, active states) */
  primary: string;
  /** Secondary color (used for borders, inactive states, accents) */
  secondary: string;
  /** Accent color (used for highlights, warnings, interactive elements) */
  accent: string;
  /** Surface color (background cards, modals, panels) */
  surface: string;
  /** Text color on surface backgrounds */
  text: string;
  /** Subdued text color (hints, secondary information) */
  onSurface: string;
};

/** All available palette names - used for UI selector options. */
export const PALETTE_NAMES = [
  'finance',
  'ocean',
  'forest',
  'sunset',
  'midnight',
] as const;

/**
 * Get a ColorPalette by name.
 * Throws for unknown palette names.
 */
export function getColorPalette(
  name: (typeof PALETTE_NAMES)[number],
): ColorPalette {
  switch (name) {
    case 'finance':
      return {
        primary: '#1E3A8A',        // Deep blue - trust, professionalism
        secondary: '#64748B',      // Slate gray - secondary text
        accent: '#059669',         // Emerald green - growth, positive
        surface: '#F8FAFC',        // Almost white - clean cards
        text: '#0F172A',           // Navy - high contrast on light
        onSurface: '#64748B',      // Muted - secondary information
      };
    case 'ocean':
      return {
        primary: '#0891B2',        // Cyan-blue - water, clarity
        secondary: '#94A3B8',      // Steel gray
        accent: '#38Bdf8',         // Sky blue - calm
        surface: '#E0F7FA',        // Light cyan - clean
        text: '#0F172A',           // Dark on light
        onSurface: '#94A3B8',      // Muted steel
      };
    case 'forest':
      return {
        primary: '#15803D',        // Forest green - growth, nature
        secondary: '#9CA3AF',      // Grayish green
        accent: '#22C55E',         // Lime green - vitality
        surface: '#F0F4C3',        // Light moss - clean
        text: '#1E293B',           // Dark slate - readable
        onSurface: '#9CA3AF',      // Muted
      };
    case 'sunset':
      return {
        primary: '#DC2626',        // Red-orange - energy, caution
        secondary: '#F87171',      // Light red
        accent: '#FBBF24',         // Amber - warmth
        surface: '#FFFBFB',        // Warm white
        text: '#1E293B',           // Dark on warm background
        onSurface: '#F87171',      // Light red secondary
      };
    case 'midnight':
      return {
        primary: '#1E293B',        // Dark blue - evening, sophistication
        secondary: '#64748B',      // Slate gray
        accent: '#A78BFA',         // Purple - creativity
        surface: '#0F172A',        // Darkest - night mode base
        text: '#F8FAFC',           // Light on dark
        onSurface: '#64748B',      // Muted on dark
      };
    default:
      throw new Error(`Unknown palette name: ${name}`);
  }
}

export default getColorPalette;
