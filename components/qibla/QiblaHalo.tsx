import { StyleSheet } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import type { Palette } from '@/constants/themes';

interface Props {
  width: number;
  height: number;
  palette: Palette;
  headingSV: SharedValue<number>;
  qiblaSV: SharedValue<number>;
}

// Soft accent glow anchored at the screen edge in the Qibla direction. It
// sweeps around the edge as you rotate the phone and brightens as you align,
// fading from the edge inward toward the centre.
export function QiblaHalo({ width, height, palette, headingSV, qiblaSV }: Props) {
  const Rg = height * 0.72; // glow radius
  const isDark = palette.scheme === 'dark';
  // Softer glow in dark mode.
  const a0 = isDark ? 0.32 : 0.5;
  const a1 = isDark ? 0.11 : 0.18;

  // Point the edge glow the same way as the marker arrow (toward the Qibla),
  // and fade it up as you align.
  const style = useAnimatedStyle(() => {
    const raw = qiblaSV.value - headingSV.value;
    const err = ((((raw % 360) + 540) % 360) - 180);
    const opacity = interpolate(Math.abs(err), [0, 70], [1, 0.18], Extrapolation.CLAMP);
    return { opacity, transform: [{ rotate: `${err}deg` }] };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { width, height }, style]}
    >
      {/* Glow blob centred on the top edge; orbits the screen centre on rotation. */}
      <Svg
        width={Rg * 2}
        height={Rg * 2}
        style={{ position: 'absolute', left: width / 2 - Rg, top: -Rg }}
      >
        <Defs>
          <RadialGradient id="qiblaHalo" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={palette.accent} stopOpacity={a0} />
            <Stop offset="0.55" stopColor={palette.accent} stopOpacity={a1} />
            <Stop offset="1" stopColor={palette.accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={Rg} cy={Rg} r={Rg} fill="url(#qiblaHalo)" />
      </Svg>
    </Animated.View>
  );
}
