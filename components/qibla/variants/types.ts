import type { SharedValue } from 'react-native-reanimated';
import type { Palette } from '@/constants/themes';

export interface CompassVariantProps {
  /** Diameter of the compass graphic. */
  size: number;
  /** Continuous (unwrapped) device heading in degrees. */
  headingSV: SharedValue<number>;
  /** Qibla bearing from true north in degrees. */
  qiblaSV: SharedValue<number>;
  palette: Palette;
  /** Whether the phone is currently pointing at the Qibla. */
  aligned: boolean;
}
