import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import {
  computeRotation,
  transformToBarChartData,
  transformToDonutData,
} from '../../lib/threeChart';
import { getColorPalette, PALETTE_NAMES } from '../../lib/colorPalette';

export type ThreeChartType = 'spending-trend' | 'category-donut' | 'daily-burn';

export interface ThreeChartProps {
  type: ThreeChartType;
  data: Array<{ label: string; value: number; color?: string }>;
  paletteName?: (typeof PALETTE_NAMES)[number];
  className?: string;
  /** Formats values for the direct labels, axis and legend. */
  formatValue?: (value: number) => string;
  /** Names the plotted measure; used in the accessible summary. */
  measureLabel?: string;
}

/** Compact default so long currency strings do not collide. */
function defaultFormatValue(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(Math.round(value));
}

/**
 * True when the app is currently rendering in dark mode.
 *
 * Read from <html> rather than context: the theme class is applied there by
 * ThemeProvider, and this keeps the chart usable without threading a prop
 * through every caller. Theme changes re-render the tree, so the value is
 * re-read whenever it can have changed.
 */
function isDarkMode(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark')
  );
}

/**
 * Lift a colour toward white.
 *
 * The palettes are tuned for light surfaces — `finance.primary` is `#1E3A8A`, a
 * deep navy that is almost invisible against the dark chart surface `#0F172A`.
 * Series colours are lifted in dark mode so the marks keep their contrast
 * rather than the theme flipping to an automatic, unvalidated inversion.
 */
function lighten(hex: string, amount: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return `#${[mix(r), mix(g), mix(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Hex → [h, s, l] with h in degrees and s/l as 0–1. */
function hexToHsl(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  if (h.length !== 6) return [210, 0.5, 0.5];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let hue: number;
  if (max === r) hue = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  return [hue * 60, s, l];
}

/** [h, s, l] → hex. */
function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const seg = Math.floor(h / 60) % 6;
  const [r, g, b] = (
    [
      [c, x, 0],
      [x, c, 0],
      [0, c, x],
      [0, x, c],
      [x, 0, c],
      [c, 0, x],
    ][seg] ?? [0, 0, 0]
  ).map((v) => v + m);
  const toHex = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * An ordinal ramp of one hue, light → dark.
 *
 * Used for the spending trend, whose x-axis is time: months have a natural
 * order, so a graduated ramp is the honest way to give them separate colours.
 * Cycling arbitrary hues would imply the months are unrelated categories and
 * would re-encode position as colour — the "value-ramp on nominal categories"
 * anti-pattern, in reverse.
 *
 * The lightness band is chosen per theme so every step keeps its contrast
 * against the surface rather than being one automatic inversion of the other.
 */
function ordinalRamp(baseHex: string, count: number, theme: 'light' | 'dark'): string[] {
  const [h, s] = hexToHsl(baseHex);
  // Keep saturation high enough to read as a colour, low enough not to shout.
  const sat = Math.min(0.9, Math.max(0.55, s));
  const [start, end] = theme === 'dark' ? [0.74, 0.44] : [0.66, 0.34];

  if (count <= 1) return [hslToHex(h, sat, (start + end) / 2)];

  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    // Interpolate in HSL, then nudge the hue slightly cooler as the series
    // darkens so adjacent steps separate without leaving the colour family.
    const lightness = start + (end - start) * t;
    const hue = (h + t * 12) % 360;
    return hslToHex(hue, sat, lightness);
  });
}

/**
 * Track the app's theme by observing the `dark` class on <html>.
 *
 * Deliberately not `useTheme()`: this is a leaf chart, and depending on the
 * provider would couple it to app state and break any caller that renders it
 * outside a provider. ThemeProvider toggles the class on <html>, so observing
 * that element is both simpler and sufficient.
 */
function useResolvedTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    isDarkMode() ? 'dark' : 'light',
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setTheme(root.classList.contains('dark') ? 'dark' : 'light');
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return theme;
}

/** Probe WebGL once. A positive probe does not guarantee a context later. */
function detectWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    return Boolean(
      probe.getContext('webgl') ||
        probe.getContext('experimental-webgl') ||
        probe.getContext('webgl2'),
    );
  } catch {
    return false;
  }
}

/**
 * Chart chrome for a resolved theme.
 *
 * The canvas is transparent, so a light floor and light gridlines would glare
 * against a dark surface. Values are chosen per theme from the same palette
 * steps rather than being one automatic inversion of the other.
 */
function chartChrome(theme: 'light' | 'dark'): {
  axis: string;
  label: string;
  floor: number;
  rail: number;
  grid: number;
  gridSub: number;
} {
  return theme === 'dark'
    ? {
        axis: '#334155',
        label: '#cbd5e1',
        floor: 0x1e293b,
        rail: 0x475569,
        grid: 0x334155,
        gridSub: 0x273449,
      }
    : {
        axis: '#e2e8f0',
        label: '#64748b',
        floor: 0xf1f5f9,
        rail: 0xcbd5e1,
        grid: 0xdbe3ec,
        gridSub: 0xe8eef4,
      };
}

/** Load three.js once and share it across every chart instance. */
let threePromise: Promise<any> | null = null;
function loadThree(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  const existing = (window as any).THREE;
  if (existing) return Promise.resolve(existing);
  if (threePromise) return threePromise;

  threePromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    script.async = true;
    script.onload = () => {
      const THREE = (window as any).THREE;
      if (THREE) resolve(THREE);
      else reject(new Error('three.js loaded but the THREE global is missing'));
    };
    script.onerror = () => reject(new Error('Failed to load three.js from the CDN'));
    document.head.appendChild(script);
  });

  return threePromise;
}

interface OverlayLabel {
  key: string;
  text: string;
  /** Percentage offsets within the plot area. */
  left: number;
  top: number;
}

const PLOT_PADDING = { top: 26, right: 18, bottom: 46, left: 56 };

/**
 * ThreeChart renders 3D financial visualizations with three.js, with a
 * canvas-2D fallback when WebGL is unavailable.
 *
 * Label handling follows the same rules on both paths:
 * - Value labels ride the marks (at the bar cap, at the segment's mid-angle).
 * - Label text uses text tokens, never the series colour, so it stays legible.
 * - The donut carries a legend, because part-to-whole has >1 series and
 *   identity must never rest on colour alone.
 * - A visually-hidden table carries every value, so nothing is gated behind
 *   hover or colour.
 *
 * The scene does NOT auto-rotate. A spinning chart moves every label out from
 * under its mark and makes bars at different depths impossible to compare, so
 * the camera is fixed and the labels stay anchored.
 */
export function ThreeChart({
  type,
  data,
  paletteName = 'finance',
  className = '',
  formatValue = defaultFormatValue,
  measureLabel = 'Amount',
}: ThreeChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'loading' | 'webgl' | 'canvas2d'>('loading');
  const [labels, setLabels] = useState<OverlayLabel[]>([]);

  /*
   * Rotation is a visible toggle, not a hidden side effect.
   *
   * Two earlier versions stopped rotating silently: one paused on `pointerenter`
   * (so it stopped precisely when the visitor pointed at the chart to read it),
   * and `prefers-reduced-motion` set rotation off with no indication at all. The
   * control below makes the state observable and reversible.
   *
   * The ref mirrors the state so the requestAnimationFrame loop can read the
   * current value without being torn down and rebuilt when it changes.
   */
  const [rotating, setRotating] = useState(true);
  const rotateRef = useRef(true);
  const applyRotating = (next: boolean) => {
    rotateRef.current = next;
    setRotating(next);
  };

  const resolvedTheme = useResolvedTheme();
  const palette = useMemo(() => getColorPalette(paletteName), [paletteName]);

  // Serialized identity: the callers hand us a freshly-mapped array, so keying
  // the effect on the array itself would rebuild the scene on every render.
  const dataKey = useMemo(
    () => data.map((d) => `${d.label}:${d.value}`).join('|'),
    [data],
  );

  const hasData = data.length > 0;
  const total = useMemo(() => data.reduce((s, d) => s + d.value, 0), [dataKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Colour assignment, by the job the colour is doing.
   *
   * - Category donut: identity. Each slice is a different category, so it uses
   *   the app's own category colours, passed in on each datum. Those are already
   *   the colours the legend and every other chart use for that category.
   *
   * - Spending trend: magnitude over ordered time. Months have a natural order,
   *   so they get a graduated single-hue ramp (light → dark) rather than
   *   arbitrary hues. Distinct hues there would imply the months are unrelated
   *   categories and would re-encode position as colour.
   *
   * Every colour is derived for the active theme rather than reusing the
   * light-surface value: `finance.primary` is `#1E3A8A`, which is nearly
   * invisible against the dark chart surface.
   */
  const seriesColors = useMemo(() => {
    if (type === 'category-donut') {
      return data.map((d) => {
        const base = d.color || palette.primary;
        return resolvedTheme === 'dark' ? lighten(base, 0.42) : base;
      });
    }
    const ramp = ordinalRamp(palette.primary, data.length, resolvedTheme);
    return data.map((d, i) => d.color || ramp[i]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, palette.primary, resolvedTheme, type]);

  // ---- 2D fallback + analytic label positions ------------------------------
  const render2D = (canvas: HTMLCanvasElement, dpr: number) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 240;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (!hasData) {
      setLabels([]);
      return;
    }

    const plotW = w - PLOT_PADDING.left - PLOT_PADDING.right;
    const plotH = h - PLOT_PADDING.top - PLOT_PADDING.bottom;
    const max = Math.max(...data.map((d) => d.value), 1);

    // Recessive hairline axes, one step off the surface.
    const chrome = chartChrome(resolvedTheme);
    ctx.strokeStyle = chrome.axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PLOT_PADDING.left, PLOT_PADDING.top);
    ctx.lineTo(PLOT_PADDING.left, PLOT_PADDING.top + plotH);
    ctx.lineTo(PLOT_PADDING.left + plotW, PLOT_PADDING.top + plotH);
    ctx.stroke();

    const slot = plotW / data.length;
    const barW = Math.min(24, Math.max(6, slot * 0.55));
    const next: OverlayLabel[] = [];
    const values = data.map((d) => d.value);
    const maxIdx = values.indexOf(Math.max(...values));
    const minIdx = values.indexOf(Math.min(...values));

    data.forEach((d, i) => {
      const barH = Math.max((d.value / max) * plotH, 0);
      const x = PLOT_PADDING.left + slot * i + (slot - barW) / 2;
      const y = PLOT_PADDING.top + plotH - barH;

      ctx.fillStyle = seriesColors[i];
      ctx.fillRect(x, y, barW, barH);

      // Value at the cap, in text tokens — never the series colour. Only the
      // extremes carry a label; see the note in the WebGL branch.
      if (i === maxIdx || i === minIdx) {
        next.push({
          key: `v-${d.label}`,
          text: formatValue(d.value),
          left: Math.min(97, Math.max(3, ((x + barW / 2) / w) * 100)),
          top: Math.max(4, ((y - 8) / h) * 100),
        });
      }

      // Category underneath the axis.
      next.push({
        key: `c-${d.label}`,
        text: d.label.length > 9 ? `${d.label.slice(0, 8)}…` : d.label,
        left: Math.min(97, Math.max(3, ((x + barW / 2) / w) * 100)),
        top: ((PLOT_PADDING.top + plotH + 18) / h) * 100,
      });
    });

    // Axis ceiling, so the labels are not the only scale reference.
    next.push({
      key: 'axis-max',
      text: formatValue(max),
      left: 3,
      top: (PLOT_PADDING.top / h) * 100,
    });

    setLabels(next);
  };

  // ---- Main render --------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let cleanup: (() => void) | undefined;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    if (!hasData) {
      setStatus('canvas2d');
      setLabels([]);
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const runWebGL = (THREE: any) => {
      if (disposed || !canvas) return;

      const w = canvas.clientWidth || 320;
      const h = canvas.clientHeight || 240;

      let renderer: any;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      } catch {
        setStatus('canvas2d');
        render2D(canvas, dpr);
        return;
      }

      renderer.setSize(w, h, false);
      renderer.setPixelRatio(dpr);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 1000);

      scene.add(new THREE.AmbientLight(0xffffff, 0.75));
      const key = new THREE.DirectionalLight(0xffffff, 0.85);
      scene.add(key);

      const group = new THREE.Group();
      /** World-space anchors the HTML labels are projected from. */
      const anchors: Array<{ key: string; text: string; pos: any }> = [];

      if (type === 'category-donut') {
        /*
         * Head-on camera, not the bar chart's raised 3/4 view.
         *
         * The ring lies in the XY plane, so an elevated camera foreshortens it
         * into an ellipse. Depth is faked instead by stacking a darker copy of
         * each segment just behind it — the silhouette stays a true circle, which
         * is what a part-to-whole chart has to read as.
         */
        camera.position.set(0, 0, 13);
        camera.lookAt(0, 0, 0);
        key.position.set(-5, 6, 9);

        const OUTER = 4;
        const INNER = 2.35;
        const DEPTH = 0.5;
        const labelRadius = (OUTER + INNER) / 2;

        for (const [i, segment] of transformToDonutData(data).entries()) {
          const sweep = segment.endAngle - segment.startAngle;
          const baseColor = new THREE.Color(seriesColors[i]);

          const geometry = new THREE.RingGeometry(
            INNER,
            OUTER,
            96,
            1,
            segment.startAngle,
            sweep,
          );

          // Extruded side wall: same arc, pushed back and darkened so the
          // silhouette reads as a solid ring rather than a flat disc.
          const sideMaterial = new THREE.MeshLambertMaterial({
            color: baseColor.clone().multiplyScalar(0.6),
            side: THREE.DoubleSide ?? 2,
          });
          const side = new THREE.Mesh(geometry, sideMaterial);
          side.position.z = -DEPTH;
          group.add(side);

          // Front face. Lambert with a slight emissive keeps the segment at one
          // recognisable colour; a standard material's per-face specular is what
          // made the ring look washed out.
          const faceMaterial = new THREE.MeshLambertMaterial({
            color: baseColor,
            emissive: baseColor.clone().multiplyScalar(0.18),
            side: THREE.DoubleSide ?? 2,
          });
          group.add(new THREE.Mesh(geometry, faceMaterial));

          // Label each segment past ~8% of the whole, so thin slivers do not
          // collide with their neighbours.
          const share = total > 0 ? (segment.value / total) * 100 : 0;
          if (share >= 8) {
            const mid = (segment.startAngle + segment.endAngle) / 2;
            anchors.push({
              key: `seg-${segment.label}`,
              text: `${segment.label} ${share.toFixed(0)}%`,
              pos: new THREE.Vector3(
                Math.cos(mid) * labelRadius,
                Math.sin(mid) * labelRadius,
                0.6,
              ),
            });
          }
        }
      } else {
        /*
         * Framing is derived from the data rather than fixed.
         *
         * The previous version capped bars at 5 units and parked the camera at
         * z≈19 over a 20-unit grid, so the bars occupied a small fraction of the
         * frame and read as pale slivers. Bars now scale to a fixed ceiling and
         * both the camera distance and the grid are sized to the series, so the
         * data fills the viewport at any series length.
         */
        const bars = transformToBarChartData(data);
        const BAR_CEILING = 8;
        const spanX = Math.max((data.length - 1) * 2, 2);
        const chrome = chartChrome(resolvedTheme);

        // Three lights: key from front-right, fill from the left to keep the
        // shadowed faces readable, and a rim from behind to separate the tops
        // from the background. One light made every bar a flat silhouette.
        key.position.set(spanX + 6, 11, 9);
        const fill = new THREE.DirectionalLight(0xffffff, 0.35);
        fill.position.set(-(spanX + 5), 5, 7);
        scene.add(fill);
        const rim = new THREE.DirectionalLight(0xffffff, 0.3);
        rim.position.set(0, 6, -9);
        scene.add(rim);

        // Floor: a subtle plate a hair below the baseline, so the bars look
        // grounded rather than floating in empty space.
        const floor = new THREE.Mesh(
          new THREE.PlaneGeometry(spanX + 6, 9),
          new THREE.MeshStandardMaterial({
            color: chrome.floor,
            roughness: 1,
            metalness: 0,
          }),
        );
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = -0.03;
        scene.add(floor);

        // Baseline rail, so bar heights have an explicit zero to read against.
        const railGeometry = new THREE.BoxGeometry(spanX + 4, 0.05, 0.05);
        const rail = new THREE.Mesh(
          railGeometry,
          new THREE.MeshBasicMaterial({ color: chrome.rail }),
        );
        rail.position.set(0, 0, 0.7);
        scene.add(rail);

        // Label the extremes only. A full currency value on every bar collides
        // with its neighbours at this width and reads as noise; the axis, the
        // legend and the table carry the rest.
        const values = data.map((d) => d.value);
        const maxIdx = values.indexOf(Math.max(...values));
        const minIdx = values.indexOf(Math.min(...values));

        for (const [i, d] of bars.entries()) {
          const barHeight = Math.max(d.height * BAR_CEILING, 0.06);
          const barW = Math.min(1.15, Math.max(0.5, (spanX + 3) / (data.length * 1.9)));
          const geometry = new THREE.BoxGeometry(barW, barHeight, barW);

          /*
           * Flat-shaded, low-metalness bars.
           *
           * `MeshStandardMaterial` with metalness above ~0.1 makes each face
           * pick up a different specular tint, which is what made the series
           * read as pale and hard to see. A matte material at full saturation
           * keeps the whole bar one recognisable colour under the key light.
           */
          const material = new THREE.MeshLambertMaterial({
            color: new THREE.Color(seriesColors[i]),
            emissive: new THREE.Color(seriesColors[i]).multiplyScalar(0.22),
          });
          const mesh = new THREE.Mesh(geometry, material);
          mesh.position.set(d.x, barHeight / 2, d.z);
          group.add(mesh);

          if (i === maxIdx || i === minIdx) {
            anchors.push({
              key: `bar-${d.label}`,
              text: formatValue(data[i].value),
              pos: new THREE.Vector3(d.x, barHeight + 0.5, d.z),
            });
          }
          anchors.push({
            key: `axis-${d.label}`,
            text: d.label,
            pos: new THREE.Vector3(d.x, -0.55, d.z),
          });
        }

        // Grid sized to the series, not a fixed 20 units, so it stays a
        // reference rather than dominating the frame.
        const grid = new THREE.GridHelper(
          Math.ceil(spanX + 6),
          Math.ceil(spanX + 6),
          chrome.grid,
          chrome.gridSub,
        );
        grid.position.y = -0.02;
        scene.add(grid);
      }

      scene.add(group);

      // Frame the bars so a short series does not sit lost in the middle. The
      // donut keeps the fixed head-on distance set above: pulling the camera
      // back would undo the framing that keeps its silhouette circular.
      if (type !== 'category-donut') {
        const spanX = Math.max((data.length - 1) * 2, 2);
        // Distance grows with width but not with height — the camera is raised
        // instead, so taller bars stay fully in frame.
        camera.position.set(0, 8.5, Math.max(spanX * 0.85, 9) + 6);
        camera.lookAt(0, 3.2, 0);
      }
      camera.updateProjectionMatrix();

      renderer.render(scene, camera);
      setStatus('webgl');

      // Project world anchors into percentage offsets for the HTML label layer.
      const project = () => {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const next: OverlayLabel[] = [];
        for (const a of anchors) {
          // Rotate the anchor with the group, so a label tracks its own bar
          // instead of drifting off it as the chart turns.
          const rotated = a.pos.clone().applyEuler(group.rotation);
          const v = rotated.project(camera);
          if (v.z > 1) continue; // behind the camera
          // Clamp inside the card: a projected anchor can land outside the
          // canvas on a wide grid, and a label there would be clipped by the
          // card or push a scrollbar.
          next.push({
            key: a.key,
            text: a.text,
            left: Math.min(97, Math.max(3, (v.x * 0.5 + 0.5) * 100)),
            top: Math.min(94, Math.max(4, (-v.y * 0.5 + 0.5) * 100)),
          });
        }
        setLabels(next);
      };

      /*
       * Rotation is driven by an explicit control, not by hovering.
       *
       * The previous version paused on `pointerenter`. The chart sits in a card
       * the visitor naturally points at while reading it, so the animation
       * stopped precisely when they looked — which reads as "it does not
       * rotate". Pausing is still useful, so it is now a visible toggle rather
       * than a hidden side effect of the cursor.
       *
       * Labels are re-projected on a timer rather than every frame: at 60fps a
       * per-frame setState would dominate the render, and label positions only
       * need to be visually smooth, not frame-accurate.
       */
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      let frame = 0;
      let lastLabelUpdate = 0;
      const LABEL_INTERVAL_MS = 66; // ~15 label updates/sec, not one per frame

      // `computeRotation` holds the animation maths (see src/lib/threeChart.ts).
      // It is pure so the behaviour is testable without a WebGL context, which
      // jsdom cannot provide — the reason two earlier "stopped rotating" defects
      // shipped unnoticed.
      const startedAt = performance.now();

      const animate = (time: number) => {
        frame = requestAnimationFrame(animate);

        // Read the ref, not a captured value: the toggle must take effect
        // without tearing down and rebuilding the whole scene.
        const rotation = computeRotation(type, time - startedAt, rotateRef.current);
        if (rotation) {
          if (rotation.axis === 'z') {
            // Accumulate for the donut: it spins without limit.
            group.rotation.z += rotation.value;
          } else {
            // Assign for the bars: the swing is absolute, not cumulative.
            group.rotation.y = rotation.value;
          }
        }

        renderer.render(scene, camera);
        if (time - lastLabelUpdate > LABEL_INTERVAL_MS) {
          lastLabelUpdate = time;
          project();
        }
      };
      project();
      frame = requestAnimationFrame(animate);

      const onResize = () => {
        const nw = canvas.clientWidth || w;
        const nh = canvas.clientHeight || h;
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh, false);
        renderer.render(scene, camera);
        project();
      };
      // Honour the OS setting on first paint, but let the visitor opt back in
      // through the toggle — reduced motion is a default, not a lock, and
      // silently disabling the animation is what made it look broken.
      if (prefersReducedMotion) applyRotating(false);

      window.addEventListener('resize', onResize);

      cleanup = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener('resize', onResize);
        renderer.dispose();
      };
    };

    if (!detectWebGL()) {
      setStatus('canvas2d');
      render2D(canvas, dpr);
      return;
    }

    loadThree()
      .then((THREE) => runWebGL(THREE))
      .catch(() => {
        if (disposed) return;
        setStatus('canvas2d');
        render2D(canvas, dpr);
      });

    return () => {
      disposed = true;
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // `resolvedTheme` is a dependency because it drives both the series colours
    // and the chart chrome; a theme switch must repaint the canvas.
  }, [type, dataKey, paletteName, hasData, resolvedTheme]);

  const summary = hasData
    ? `${type === 'category-donut' ? 'Category breakdown' : 'Spending trend'}: ${
        data.length
      } ${measureLabel.toLowerCase()} values, total ${formatValue(total)}.`
    : `No data for this period.`;

  return (
    <div className={className}>
      <div className="relative w-full h-80">
        <canvas
          ref={canvasRef}
          className="w-full h-full rounded-xl border border-slate-200 dark:border-slate-700"
          role="img"
          aria-label={summary}
        />

        {/*
          Direct labels, projected from the marks.
          Text tokens, never the series colour. A surface-coloured halo keeps
          them readable where a label overlaps a bar or a gridline — without it
          the text sinks into the fill behind it.
        */}
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          {labels.map((l) => (
            <span
              key={l.key}
              className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded px-1 text-[11px] font-semibold tabular-nums text-slate-700 bg-white/85 ring-1 ring-white/85 dark:text-slate-200 dark:bg-slate-900/85 dark:ring-slate-900/85"
              style={{ left: `${l.left}%`, top: `${l.top}%` }}
            >
              {l.text}
            </span>
          ))}
        </div>

        {status === 'loading' && hasData && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-50/80 dark:bg-slate-900/80">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Loading 3D visualization…
            </span>
          </div>
        )}

        {!hasData && (
          <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              No data for this period
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add an expense to see this chart.
            </p>
          </div>
        )}

        {status === 'canvas2d' && hasData && (
          <div className="absolute bottom-2 right-3 rounded-md bg-slate-900/70 px-2 py-1 text-[10px] text-slate-100">
            2D fallback — WebGL unavailable
          </div>
        )}

        {/*
          Rotation control.

          Shown only when the 3D scene is the thing on screen — the 2D fallback
          is a still image with nothing to rotate, so offering the toggle there
          would promise motion the renderer cannot produce.
        */}
        {status === 'webgl' && hasData && (
          <button
            type="button"
            onClick={() => applyRotating(!rotating)}
            aria-pressed={rotating}
            aria-label={rotating ? 'Pause rotation' : 'Start rotation'}
            className="absolute top-2 right-2 min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
          >
            {rotating ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {rotating ? 'Pause' : 'Rotate'}
          </button>
        )}
      </div>

      {/* A legend is required whenever more than one series carries meaning. */}
      {hasData && data.length > 1 && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
          {data.map((d, i) => (
            <li key={d.label} className="flex items-center gap-1.5 text-[11px]">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: seriesColors[i] }}
                aria-hidden="true"
              />
              <span className="text-slate-600 dark:text-slate-300">{d.label}</span>
              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                {formatValue(d.value)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Table view: every value reachable without hover or colour. */}
      {hasData && (
        <table className="sr-only">
          <caption>{type === 'category-donut' ? 'Category breakdown' : 'Spending trend'}</caption>
          <thead>
            <tr>
              <th scope="col">Label</th>
              <th scope="col">{measureLabel}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label}>
                <th scope="row">{d.label}</th>
                <td>{formatValue(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default ThreeChart;
