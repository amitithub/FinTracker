import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThreeChart } from '../components/charts/ThreeChart';

/**
 * Regression tests for the 3D chart component.
 *
 * The canvas must always be mounted. An earlier version returned the "WebGL not
 * available" placeholder *instead of* the canvas, so `canvasRef.current` stayed
 * null, the three.js loader bailed at its first guard, and the chart was stuck
 * on the placeholder forever — even where WebGL works. Status is now an overlay
 * on a canvas that always exists.
 *
 * Labels, the legend and the table view are asserted here because they are the
 * channels that make the chart readable: the value labels ride the marks, the
 * legend carries identity for multi-series data, and the table guarantees every
 * value is reachable without hover or colour.
 *
 * jsdom has no WebGL, so these exercise the 2D-canvas fallback — the same path a
 * WebGL-less browser takes.
 */

const SPEND = [
  { label: 'Housing', value: 27268 },
  { label: 'Healthcare', value: 25126 },
  { label: 'Other', value: 16860 },
];

const CATEGORIES = [
  { label: 'Housing', value: 27268, color: '#2563EB' },
  { label: 'Food', value: 12000, color: '#0D9488' },
  { label: 'Travel', value: 8000, color: '#D97706' },
];

describe('ThreeChart', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    const ctx = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      textAlign: '',
      globalAlpha: 1,
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      (type: string) => (type === '2d' ? (ctx as any) : null),
    );
  });

  it('always mounts a canvas, even when WebGL is unavailable', () => {
    const { container } = render(<ThreeChart type="spending-trend" data={SPEND} />);
    expect(container.querySelector('canvas')).not.toBeNull();
  });

  it('draws a 2D fallback chart rather than an empty placeholder', async () => {
    render(<ThreeChart type="spending-trend" data={SPEND} />);
    expect(await screen.findByText(/2D fallback/i)).toBeInTheDocument();
  });

  it('renders a direct value label for each bar', async () => {
    const { container } = render(
      <ThreeChart type="spending-trend" data={SPEND} formatValue={(v) => `${v}`} />,
    );

    // Labels are drawn into the overlay layer after the canvas renders.
    const overlay = container.querySelector('[aria-hidden="true"].absolute.inset-0');
    expect(overlay).not.toBeNull();
    expect(overlay!.textContent).toContain('27268');
  });

  it('shows a legend for multi-series data so identity is not colour-alone', () => {
    render(<ThreeChart type="category-donut" data={CATEGORIES} />);

    // Rendered twice: once in the legend, once as the table row header.
    expect(screen.getAllByText('Housing').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Travel').length).toBeGreaterThanOrEqual(2);
  });

  it('exposes every value in a table so nothing is gated behind hover', () => {
    render(<ThreeChart type="spending-trend" data={SPEND} />);

    const table = screen.getByRole('table');
    expect(table).toBeInTheDocument();
    expect(table.textContent).toContain('Housing');
    expect(table.textContent).toContain('Healthcare');
    expect(table.textContent).toContain('Other');
  });

  it('shows an explicit empty state when there is no data', async () => {
    render(<ThreeChart type="spending-trend" data={[]} />);

    expect(await screen.findByText(/No data for this period/i)).toBeInTheDocument();
    expect(screen.queryByText(/2D fallback/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('describes the series in the accessible label', () => {
    render(
      <ThreeChart
        type="category-donut"
        data={CATEGORIES}
        measureLabel="Spend (INR)"
      />,
    );
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      expect.stringMatching(/3.*values.*total/i),
    );
  });

  it('uses the injected formatter for the legend and table values', () => {
    render(
      <ThreeChart
        type="spending-trend"
        data={SPEND}
        formatValue={(v) => `₹${v}`}
      />,
    );
    expect(screen.getByRole('table').textContent).toContain('₹27268');
  });
});
