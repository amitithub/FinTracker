import { describe, expect, it } from 'vitest';
import {
  computeRotation,
  isThreeJSAvailable,
  SWING_AMPLITUDE,
  SWING_PERIOD_MS,
  transformToBarChartData,
  transformToDonutData,
} from '../lib/threeChart';

describe('Three.js Chart Integration (UI/UX Design)', () => {
  it('detects Three.js availability in test environment', () => {
    // jsdom typically doesn't have WebGL, so this should be false
    expect(isThreeJSAvailable()).toBe(false);
  });

  it('transforms bar chart data correctly', () => {
    const input = [
      { label: 'Housing', value: 27268 },
      { label: 'Healthcare', value: 25126 },
      { label: 'Other', value: 16860 },
    ];

    const result = transformToBarChartData(input);

    expect(result).toHaveLength(3);
    expect(result[0].label).toBe('Housing');
    expect(result[0].height).toBeCloseTo(1, 2); // Housing has highest value
    expect(result[1].label).toBe('Healthcare');
    expect(result[2].label).toBe('Other');
  });

  it('handles equal values in bar chart transform', () => {
    const input = [
      { label: 'A', value: 100 },
      { label: 'B', value: 100 },
      { label: 'C', value: 100 },
    ];

    const result = transformToBarChartData(input);

    expect(result).toHaveLength(3);
    expect(result.every((d) => d.height === 1)).toBe(true);
  });

  it('transforms donut chart data correctly', () => {
    const input = [
      { label: 'Housing', value: 27268 },
      { label: 'Healthcare', value: 25126 },
      { label: 'Other', value: 16860 },
    ];

    const result = transformToDonutData(input);

    expect(result).toHaveLength(3);
    expect(result[0].label).toBe('Housing');
    expect(result[0].percentage).toBeGreaterThan(30);
    expect(result[0].percentage).toBeLessThan(50);
    expect(result[1].label).toBe('Healthcare');
    expect(result[2].label).toBe('Other');
  });

  it('handles zero total in donut chart transform', () => {
    const result = transformToDonutData([]);
    expect(result).toEqual([]);
  });

  /*
   * Rotation.
   *
   * Two earlier revisions stopped rotating silently — one paused on hover, one
   * was disabled by `prefers-reduced-motion` — and nothing failed, because the
   * animation lived inside a requestAnimationFrame loop that jsdom (no WebGL)
   * can never reach. The maths is now a pure function so this behaviour is
   * actually pinned.
   */
  describe('computeRotation', () => {
    it('returns nothing when rotation is off, so the chart holds its pose', () => {
      expect(computeRotation('spending-trend', 5000, false)).toBeNull();
      expect(computeRotation('category-donut', 5000, false)).toBeNull();
    });

    it('swings the bars rather than spinning them', () => {
      // A full turn would render a time axis reversed for half of every cycle,
      // so bars must stay inside the swing band.
      const samples = [0, 1000, 2250, 4500, 6750, 9000, 13_500];
      for (const t of samples) {
        const r = computeRotation('spending-trend', t, true);
        expect(r).not.toBeNull();
        expect(r!.axis).toBe('y');
        expect(Math.abs(r!.value)).toBeLessThanOrEqual(SWING_AMPLITUDE + 1e-9);
      }
    });

    it('actually moves the bars over time', () => {
      // Guards the defect class directly: rotation that is "on" but constant.
      const a = computeRotation('spending-trend', 0, true)!.value;
      const b = computeRotation('spending-trend', 2250, true)!.value;
      const c = computeRotation('spending-trend', 4500, true)!.value;
      expect(b).not.toBeCloseTo(a, 3);
      expect(c).not.toBeCloseTo(b, 3);
    });

    it('starts the bars at centre and reaches the extremes at the quarter points', () => {
      expect(computeRotation('spending-trend', 0, true)!.value).toBeCloseTo(0, 6);
      // A quarter and three quarters through the cycle hit the swing limits.
      expect(computeRotation('spending-trend', SWING_PERIOD_MS / 4, true)!.value).toBeCloseTo(
        SWING_AMPLITUDE,
        6,
      );
      expect(
        computeRotation('spending-trend', (SWING_PERIOD_MS * 3) / 4, true)!.value,
      ).toBeCloseTo(-SWING_AMPLITUDE, 6);
    });

    it('completes one swing per period', () => {
      const start = computeRotation('spending-trend', 0, true)!.value;
      const nextCycle = computeRotation('spending-trend', SWING_PERIOD_MS, true)!.value;
      expect(nextCycle).toBeCloseTo(start, 6);
    });

    it('spins the donut in its own plane, so its silhouette stays circular', () => {
      const r = computeRotation('category-donut', 0, true);
      // Rotating a face-on ring around Y would foreshorten it into an ellipse.
      expect(r!.axis).toBe('z');
      expect(r!.value).toBeGreaterThan(0);
    });

    it('keeps spinning the donut as time advances', () => {
      const later = computeRotation('category-donut', 30_000, true);
      expect(later!.value).toBe(computeRotation('category-donut', 0, true)!.value);
      expect(later!.value).toBeGreaterThan(0);
    });
  });
});
