# FinTrack — Charts, Colour & the 3D View

How the app chooses a chart, assigns colour, and where the three.js view fits. The rules here are
applied consistently; a change that breaks one of them is a regression, not a preference.

## The SVG charts (primary)

| Chart | File | Job |
|---|---|---|
| Spending trend (6 months) | `src/components/charts/SpendingTrendChart.tsx` | Change over time; line/area, bar mode, budget-cap reference line, click-to-select-month |
| Spend pace | `src/components/charts/DailySpendLineChart.tsx` | Cumulative vs daily burn within a month or a filtered set |
| Category share | `src/components/charts/CategoryDonutChart.tsx` | Part-to-whole; **clickable to filter Reports** |

These are the app's default visualisations. They need no WebGL, render identically everywhere, are
keyboard-reachable and are covered by the UI tests.

## The 3D view (`ThreeChart.tsx`)

`src/components/charts/ThreeChart.tsx` renders a three.js scene loaded from a CDN, with a
canvas-2D fallback when WebGL is unavailable. It is used in **one** place: the 3D Spending Trend on
Overview.

### Only the spending trend is 3D — the category donut is not

An earlier revision rendered both a 3D spending trend and a 3D category breakdown. The 3D donut was
**removed**, because the SVG `CategoryDonutChart` is strictly better at that job:

- its slices are **clickable** to filter Reports; a canvas cannot be
- it uses the app's own category colours, so it agrees with every legend
- it needs no WebGL and always renders
- it is accessible and tested

A second, non-interactive ring duplicating it in 3D was decoration, not information.

### Why the canvas is always mounted

The component renders the `<canvas>` unconditionally and overlays its status on top. An earlier version
returned the "WebGL unavailable" placeholder **instead of** the canvas, so `canvasRef.current` stayed
`null`, the three.js loader bailed at its first guard, and the chart was permanently stuck on its
placeholder on every machine — including ones with working WebGL. Status is now an overlay; the canvas
is always in the DOM so a context can be acquired.

When WebGL is genuinely absent, a 2D chart is drawn on that same canvas rather than an empty box.

### Why the render effect depends on a string, not the data array

Callers pass a freshly-mapped array, and `getColorPalette()` returns a **fresh object per call**. With
either in the effect's dependency array the scene was torn down and rebuilt on every render and no data
was ever drawn. The effect depends on `dataKey` (a serialized `label:value` join) and the palette
*name*.

### Rotation

- **Bars** swing ±26° on a 16s cycle. A full 360° turn was rejected: the x-axis is time, so a full
  rotation shows the months from behind and in reverse, and the chart is unreadable for half of every
  cycle. Oscillating keeps the 3D motion while the axis always reads left-to-right.
- **The donut** (if ever re-enabled) spins in its own plane. Rotating a face-on ring around Y would
  foreshorten it back into the ellipse the head-on camera exists to avoid.
- Rotation **pauses on hover** so a value can be read, and is skipped entirely under
  `prefers-reduced-motion`.
- Labels are re-projected ~15×/sec, not per frame: a per-frame `setState` would dominate the render.

## Colour rules

Colour is assigned by the **job it does**, and the two charts do different jobs.

### Magnitude over ordered time → an ordinal ramp

The spending trend's x-axis is time. Months have a natural order, so they take a graduated **single-hue
ramp**, light → dark (`ordinalRamp`). Distinct hues there would imply the months are unrelated
categories and would re-encode position as colour.

### Identity → the categorical palette

The category donut and every legend use the app's own category colours from
`CATEGORY_COLORS` in `src/types/expense.ts`. Colour follows the category, never its rank, so filtering a
category out does not repaint the survivors.

**`Other` is `#A16207`, not slate gray.** The palette validator failed the previous `#64748B` on the
chroma floor — it "reads gray", which makes its legend swatch indistinguishable from the chart's own
axis and grid ink. Every category is a series, so every category needs a series colour.

### Verify the palette; do not eyeball it

Run the validator rather than reasoning about colour distances:

```bash
node scripts/validate_palette.js "#2563EB,#0D9488,#D97706,#6366F1,#E11D48,#8B5CF6,#EC4899,#0284C7,#16A34A,#A16207" --mode light
```

It checks the lightness band, the chroma floor, adjacent-pair CVD separation, the normal-vision floor and
contrast against the surface. A CVD ΔE in the 6–8 band is legal **only** with secondary encoding, which
these charts have (direct labels, a legend, and a table view).

### Dark mode is selected, not inverted

The palettes are tuned for light surfaces — `finance.primary` is `#1E3A8A`, a deep navy that is nearly
invisible against the dark chart surface `#0F172A`. Dark mode therefore derives its own steps:
series colours are lifted (`lighten`) and the ramp gets its own lightness band, rather than reusing the
light values.

## Labels, legend and the table view

- **Value labels ride the marks** — at the bar cap, or at a segment's mid-angle.
- **Only the extremes are labelled** on the trend (max and min). A full currency value on every bar
  collides with its neighbours at this width and goes unread; the axis, the legend and the table carry
  the rest. The donut labels segments past ~8% of the whole, so thin slivers do not overlap.
- **Label text uses text tokens, never the series colour.** A light categorical hue is illegible as
  text on the surface. On the 3D canvas each label carries a surface-coloured halo so it stays readable
  where it crosses a bar or a gridline.
- **A legend is present whenever more than one series carries meaning**, so identity never rests on
  colour alone.
- **A visually-hidden table** carries every label and value, so nothing is gated behind hover, canvas
  rendering or colour.
- Projected 3D labels are **clamped inside the card** (3–97% horizontally) so they cannot be clipped or
  force a scrollbar.

## Checklist for changing a chart

1. Decide the job first — magnitude, identity, time, or a single number. The job picks the form.
2. Assign colour by that job; do not invent a hue per bar on an ordered or nominal axis.
3. Run the palette validator if you touched a categorical colour.
4. Keep the legend (≥2 series) and the table view.
5. Check both themes; dark mode needs its own values.
6. Look at the rendered chart — the validator checks colour, not layout. Watch for label collisions and
   overflow at the mobile width.
