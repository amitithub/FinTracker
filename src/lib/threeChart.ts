/**
 * Three.js-powered 3D visualization system for FinTrack UI/UX.
 * Provides optional 3D versions of charts using WebGL.
 * Falls back gracefully when WebGL is unavailable.
 */

export type ThreeChartType = 'spending-trend' | 'category-donut' | 'daily-burn';

export interface ThreeChartProps {
  type: ThreeChartType;
  width: number;
  height: number;
  data: Array<{ label: string; value: number; color?: string }>;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    surface: string;
  };
}

/** Bars swing ±26°; a full turn would show a time axis reversed. */
export const SWING_AMPLITUDE = 0.45;
/** Swing period in ms. Fast enough to read as motion, slow enough to read. */
export const SWING_PERIOD_MS = 9_000;
/** Radians added per frame for the donut's continuous spin. */
export const DONUT_SPIN = 0.0016;

/**
 * The rotation to apply at a given frame time, as an Euler angle.
 *
 * Extracted as a pure function so the animation is testable without a WebGL
 * context — jsdom has none, so a defect here cannot otherwise be caught. Two
 * earlier revisions stopped rotating silently (one paused on hover, one was
 * disabled by `prefers-reduced-motion`), and nothing failed, because no test
 * could reach the loop at all.
 *
 * Returns `null` when rotation is off, so the caller leaves the current
 * orientation untouched rather than snapping the chart back to zero.
 */
export function computeRotation(
  type: ThreeChartType,
  elapsedMs: number,
  rotating: boolean,
): { axis: 'x' | 'y' | 'z'; value: number } | null {
  if (!rotating) return null;

  if (type === 'category-donut') {
    // Spin inside its own plane. Rotating a face-on ring around Y would
    // foreshorten it into the ellipse the head-on camera exists to avoid.
    return { axis: 'z', value: DONUT_SPIN };
  }

  // Bars oscillate rather than spin: the x-axis is time, and a full rotation
  // would render the months reversed for half of every cycle.
  const phase = (elapsedMs / SWING_PERIOD_MS) * Math.PI * 2;
  return { axis: 'y', value: Math.sin(phase) * SWING_AMPLITUDE };
}

/**
 * Check if Three.js/WebGL is available in the current environment.
 */
export function isThreeJSAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const canvas = document.createElement('canvas');
  const gl =
    canvas.getContext('webgl') || canvas.getContext('webgl2');
  return !!gl;
}

/**
 * Transform financial data into Three.js-compatible bar chart format.
 * Creates evenly spaced bars along X axis, height proportional to value.
 */
export function transformToBarChartData(
  data: Array<{ label: string; value: number }>,
): Array<{
  x: number;
  y: number;
  z: number;
  height: number;
  label: string;
}> {
  const maxValue = Math.max(
    ...data.map((d) => d.value),
    1,
  );
  return data.map((d, i) => ({
    x: i * 2 - (data.length - 1),
    y: 0,
    z: 0,
    height: d.value / maxValue,
    label: d.label,
  }));
}

/**
 * Transform financial data into Three.js-compatible pie/donut format.
 * Returns segments with angle ranges for radial placement.
 */
export function transformToDonutData(
  data: Array<{ label: string; value: number }>,
): Array<{
  startAngle: number;
  endAngle: number;
  label: string;
  value: number;
  percentage: number;
}> {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  if (total === 0) return [];

  let currentAngle = 0;
  return data.map((d) => {
    const sweepAngle = (d.value / total) * 2 * Math.PI;
    const segment = {
      startAngle: currentAngle,
      endAngle: currentAngle + sweepAngle,
      label: d.label,
      value: d.value,
      percentage: (d.value / total) * 100,
    };
    currentAngle += sweepAngle;
    return segment;
  });
}

export default isThreeJSAvailable;
