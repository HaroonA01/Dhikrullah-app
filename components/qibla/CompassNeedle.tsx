import Svg, { Circle, Polygon } from 'react-native-svg';
import type { Palette } from '@/constants/themes';

interface Props {
  size: number;
  palette: Palette;
}

// Mix a hex colour toward white by `amt` (0–1). Falls back to the input if it
// isn't a parseable hex (e.g. an rgba string).
function lighten(hex: string, amt: number): string {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((ch) => ch + ch).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amt);
  return `#${[mix(r), mix(g), mix(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

// A Safari-style compass needle: two triangles meeting at the centre forming a
// slim diamond. North half = theme accent; south half = theme bgTop (adapts to
// light/dark). Rendered centred; the parent rotates it to point north.
// Colour of the south needle half — lighten off bgTop so it stays visible,
// more on dark backgrounds (e.g. Arabian Night, which has no light mode).
// Shared with the ring arrow so they match.
export function needleSouthColor(palette: Palette): string {
  return lighten(palette.bgTop, palette.scheme === 'dark' ? 0.72 : 0.4);
}

export function CompassNeedle({ size, palette }: Props) {
  const south = needleSouthColor(palette);
  const c = size / 2;
  const L = size * 0.34; // half-length of the needle
  const w = size * 0.075; // half-width at the centre
  const cap = size * 0.03;
  // Tone the accent down in dark mode so the needle isn't glaring.
  const northOpacity = palette.scheme === 'dark' ? 0.82 : 1;

  const northPts = `${c},${c - L} ${c - w},${c} ${c + w},${c}`;
  const southPts = `${c},${c + L} ${c - w},${c} ${c + w},${c}`;

  return (
    <Svg width={size} height={size}>
      <Polygon points={southPts} fill={south} />
      <Polygon points={northPts} fill={palette.accent} fillOpacity={northOpacity} />
      {/* centre pin — accent dims with the needle in dark mode */}
      <Circle cx={c} cy={c} r={cap} fill={palette.accent} fillOpacity={northOpacity} />
      <Circle cx={c} cy={c} r={cap * 0.4} fill={palette.bgMid} />
    </Svg>
  );
}
