import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { QiblaKaaba } from '@/components/qibla/QiblaKaaba';
import { CompassNeedle, needleSouthColor } from '@/components/qibla/CompassNeedle';
import type { CompassVariantProps } from './types';

const AnimatedPath = Animated.createAnimatedComponent(Path);

// A narrow ring track with the Kaaba fixed just outside the top. The band
// between the two rings fills from the top down to your current facing, closing
// as you align. Cardinal letters rotate with the device.
export function ArcProgress({ size, headingSV, qiblaSV, palette }: CompassVariantProps) {
  const c = size / 2;
  const outerR = size / 2 - 2;
  const GAP = 15; // distance between the two rings (the fillable band)
  const innerR = outerR - GAP;
  const bandR = (outerR + innerR) / 2;
  const K = size * 0.2;
  const KB = K * 0.9; // Kaaba badge diameter
  const isDark = palette.scheme === 'dark';
  // Softer, less glaring tones in dark mode.
  const faint = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.13)';
  const arrowColor = needleSouthColor(palette); // match the south needle
  const arcOpacity = isDark ? 0.85 : 1;
  // Solid triangular arrowhead with a concave curved back (pointing left;
  // flipped by side).
  const AW = 46; // length
  const AH = 40; // span
  const arrowPath =
    `M2,${AH / 2} L${AW},3 ` +
    `Q${AW * 0.6},${AH / 2} ${AW},${AH - 3} Z`;

  // Small tick marks every 15° just inside the ring — longer at the intercardinal
  // points (NE/SE/SW/NW), skipped at the four cardinals where the letters sit.
  // They live on the rotating dial so they turn with N/S/E/W.
  const ticks: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
  for (let a = 0; a < 360; a += 15) {
    if (a % 90 === 0) continue;
    const major = a % 45 === 0;
    const rad = (a * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dy = -Math.cos(rad);
    const rO = innerR - 3;
    const rI = innerR - (major ? 11 : 7);
    ticks.push({ x1: c + rO * dx, y1: c + rO * dy, x2: c + rI * dx, y2: c + rI * dy, major });
  }

  // Filled band from the top (Kaaba) to the marker, short way round.
  const arcProps = useAnimatedProps(() => {
    const raw = qiblaSV.value - headingSV.value;
    const err = ((((raw % 360) + 540) % 360) - 180);
    const abs = Math.abs(err);
    // Fade the progress bar out as you close in; gone within 5°.
    const op = interpolate(abs, [5, 12], [0, arcOpacity], Extrapolation.CLAMP);
    if (abs < 0.4) return { d: '', strokeOpacity: 0 };
    const start = -Math.PI / 2; // top
    const end = start + (err * Math.PI) / 180;
    const p0x = c + bandR * Math.cos(start);
    const p0y = c + bandR * Math.sin(start);
    const p1x = c + bandR * Math.cos(end);
    const p1y = c + bandR * Math.sin(end);
    const sweep = err > 0 ? 1 : 0;
    return { d: `M${p0x} ${p0y} A${bandR} ${bandR} 0 0 ${sweep} ${p1x} ${p1y}`, strokeOpacity: op };
  });

  const markStyle = useAnimatedStyle(() => {
    const raw = qiblaSV.value - headingSV.value;
    const err = ((((raw % 360) + 540) % 360) - 180);
    return { transform: [{ rotate: `${err}deg` }] };
  });
  const dialStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-headingSV.value}deg` }] }));
  // Flip the marker arrow so it always points along the ring toward the Kaaba.
  const flipStyle = useAnimatedStyle(() => {
    const raw = qiblaSV.value - headingSV.value;
    const err = ((((raw % 360) + 540) % 360) - 180);
    return { transform: [{ scaleX: err >= 0 ? 1 : -1 }] };
  });
  // Full when far; starts fading once within 45° and fully gone by 3°.
  const arrowFade = useAnimatedStyle(() => {
    const raw = qiblaSV.value - headingSV.value;
    const err = ((((raw % 360) + 540) % 360) - 180);
    return { opacity: interpolate(Math.abs(err), [3, 45], [0, 1], Extrapolation.CLAMP) };
  });
  return (
    <View style={{ width: size, height: size }}>
      {/* ring track + filled band */}
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={c} cy={c} r={outerR} stroke={faint} strokeWidth={1.5} fill="none" />
        <Circle cx={c} cy={c} r={innerR} stroke={faint} strokeWidth={1.5} fill="none" />
        <AnimatedPath
          animatedProps={arcProps}
          stroke={palette.accent}
          strokeWidth={GAP}
          strokeLinecap="round"
          fill="none"
        />
      </Svg>

      {/* rotating needle + cardinal letters (all track north) */}
      <Animated.View style={[StyleSheet.absoluteFill, dialStyle]} pointerEvents="none">
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          {ticks.map((t, i) => (
            <Line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={faint}
              strokeWidth={t.major ? 2 : 1}
              strokeLinecap="round"
            />
          ))}
        </Svg>
        <View style={StyleSheet.absoluteFill}>
          <CompassNeedle size={size} palette={palette} />
        </View>
        <Text style={[styles.card, { top: c - innerR + 4, left: c - 10, color: palette.accent }]}>N</Text>
        <Text style={[styles.card, { top: c + innerR - 24, left: c - 10, color: palette.textDim }]}>S</Text>
        <Text style={[styles.card, { top: c - 10, left: c + innerR - 24, color: palette.textDim }]}>E</Text>
        <Text style={[styles.card, { top: c - 10, left: c - innerR + 4, color: palette.textDim }]}>W</Text>
      </Animated.View>

      {/* marker arrow at your current facing — fades out as you align */}
      <Animated.View style={[StyleSheet.absoluteFill, markStyle, arrowFade]} pointerEvents="none">
        <Animated.View style={[styles.arrowWrap, { top: c - bandR - AH / 2, width: AW, height: AH }, flipStyle]}>
          <Svg width={AW} height={AH}>
            <Path
              d={arrowPath}
              fill={arrowColor}
              stroke={palette.accent}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>
      </Animated.View>

      {/* Kaaba sitting on the ring at the top */}
      <View style={[styles.kaaba, { top: c - bandR - KB / 2 }]} pointerEvents="none">
        <QiblaKaaba size={KB} palette={palette} headingSV={headingSV} qiblaSV={qiblaSV} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', fontSize: 15, fontWeight: '700', width: 20, textAlign: 'center' },
  arrowWrap: { position: 'absolute', alignSelf: 'center', width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  kaaba: { position: 'absolute', alignSelf: 'center' },
});
