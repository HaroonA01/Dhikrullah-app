import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedProps,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, Line } from 'react-native-svg';
import type { Palette } from '@/constants/themes';
import { needleSouthColor } from '@/components/qibla/CompassNeedle';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  size: number;
  palette: Palette;
  headingSV: SharedValue<number>;
  qiblaSV: SharedValue<number>;
}

// Kaaba wireframe (from the supplied Qibla.svg), cleaned so every line shares
// exact endpoints. White badge with an accent outline. As you align, a
// font-colour fill grows inward from the edge; wherever it overlaps the Kaaba,
// the outline switches to white. Original art space: 345 × 364, centre (172.5, 182).
const LINES: [number, number, number, number][] = [
  [0.47, 53.64, 0.63, 302.72], [0.63, 302.72, 172.29, 363.48], [172.29, 363.48, 343.46, 302.72],
  [343.45, 53.64, 343.46, 302.72], [0.47, 53.64, 172.29, 115.49], [172.29, 115.49, 343.45, 53.64],
  [0.47, 53.64, 172.3, 0.48], [172.3, 0.48, 343.45, 53.64], [80.34, 54.66, 173.12, 88.11],
  [173.12, 88.11, 265.36, 54.66], [80.34, 54.66, 173.12, 26.07], [173.12, 26.07, 265.36, 54.66],
  [0.46, 95.49, 172.79, 157.49], [172.79, 157.49, 343.12, 95.49], [0.47, 145.49, 173.29, 209.49],
  [173.29, 209.49, 343.12, 145.49], [0.48, 175.49, 18.64, 182.72], [18.64, 182.72, 18.62, 208.72],
  [0.45, 202.48, 18.62, 208.72], [344.11, 176.49, 325.95, 183.72], [325.95, 183.72, 325.96, 209.72],
  [344.14, 203.48, 325.96, 209.72], [37.62, 191.72, 37.64, 214.72], [37.64, 214.72, 70.64, 227.72],
  [71.12, 202.72, 70.64, 227.72], [37.62, 191.72, 71.12, 202.72], [89.62, 210.72, 89.64, 233.72],
  [89.64, 233.72, 122.64, 246.72], [123.12, 221.72, 122.64, 246.72], [89.62, 210.72, 123.12, 221.72],
  [254.97, 210.72, 254.95, 233.72], [254.95, 233.72, 221.95, 246.72], [221.47, 221.72, 221.95, 246.72],
  [254.97, 210.72, 221.47, 221.72], [307.97, 191.72, 307.95, 214.72], [307.95, 214.72, 274.95, 227.72],
  [274.47, 202.72, 274.95, 227.72], [307.97, 191.72, 274.47, 202.72], [142.63, 227.72, 142.63, 253.72],
  [142.63, 253.72, 172.79, 264.49], [172.79, 264.49, 202.96, 253.72], [142.63, 227.72, 172.29, 238.49],
  [172.29, 238.49, 202.46, 227.72], [202.46, 227.72, 202.96, 253.72],
];

const ART_CX = 172.4;
const ART_CY = 186.5; // vertex centroid — balances the bottom-heavy wireframe
const ART_R = 218; // max distance from centre to any vertex
const VIEW = 400; // square viewBox
const FILL_RANGE = 90; // degrees over which the fill grows in (0 = fully filled)

export function QiblaKaaba({ size, palette, headingSV, qiblaSV }: Props) {
  const c = VIEW / 2;
  const badgeR = VIEW / 2 - 2;
  const fit = (badgeR * 0.82) / ART_R;
  const stroke = (1.3 * VIEW) / size;
  const badgeColor = needleSouthColor(palette); // match the ring arrow
  const dim = palette.scheme === 'dark' ? 0.82 : 1; // match the needle accent in dark
  // Bake the fit transform into the coordinates so the clip circle (in root
  // space) isn't moved by a group transform — otherwise it clips off-centre.
  const px = (x: number) => c + fit * (x - ART_CX);
  const py = (y: number) => c + fit * (y - ART_CY);

  // Radius of the still-white inner disc: full when far, 0 when aligned.
  // Two separate hooks — an animatedProps result shouldn't be shared across
  // elements (only one would bind, leaving the clip circle without a radius).
  const innerR = () => {
    'worklet';
    const raw = qiblaSV.value - headingSV.value;
    const err = ((((raw % 360) + 540) % 360) - 180);
    // Full fill holds within 3°; only starts reducing once you're more than 3° out.
    const f = interpolate(Math.abs(err), [3, FILL_RANGE], [1, 0], Extrapolation.CLAMP);
    return badgeR * (1 - f);
  };
  const carveProps = useAnimatedProps(() => ({ r: innerR() }));
  const clipProps = useAnimatedProps(() => ({ r: innerR() }));

  const lineEls = (color: string, opacity = 1) =>
    LINES.map((l, i) => (
      <Line key={i} x1={px(l[0])} y1={py(l[1])} x2={px(l[2])} y2={py(l[3])} stroke={color} strokeOpacity={opacity} strokeWidth={stroke} strokeLinecap="round" />
    ));

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${VIEW} ${VIEW}`}>
      <Defs>
        <ClipPath id="innerDisc">
          <AnimatedCircle cx={c} cy={c} animatedProps={clipProps} />
        </ClipPath>
      </Defs>

      {/* theme-colour fill (whole badge), then the badge-colour inner disc carves it back */}
      <Circle cx={c} cy={c} r={badgeR} fill={palette.accent} fillOpacity={dim} />
      <AnimatedCircle cx={c} cy={c} animatedProps={carveProps} fill={badgeColor} />

      {/* badge-colour Kaaba outline — reads on the filled area */}
      <G>{lineEls(badgeColor)}</G>
      {/* accent Kaaba outline — clipped to the still-white inner disc */}
      <G clipPath="url(#innerDisc)">{lineEls(palette.accent, dim)}</G>

      {/* theme-colour border ring */}
      <Circle cx={c} cy={c} r={badgeR - stroke / 2} fill="none" stroke={palette.accent} strokeOpacity={dim} strokeWidth={stroke} />
    </Svg>
  );
}
