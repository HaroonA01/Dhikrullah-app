import { useEffect, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Share2 } from 'lucide-react-native';
import { useTheme } from '@/context/ThemeContext';
import { hapticsLight } from '@/lib/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const H = 56; // button height
const RADIUS = 16; // rounded-rectangle corner radius
const BAND = 64; // width of the light band
const BAND_H = H * 2.4; // tall enough to cover the button when tilted

interface Props {
  label: string;
  onPress: () => void;
}

// Rounded-rectangle theme-coloured button with a soft diagonal light that
// sweeps across it every few seconds — a gentle, natural shine.
export function AnimatedShareButton({ label, onPress }: Props) {
  const { palette } = useTheme();
  const [width, setWidth] = useState(0);

  const scale = useSharedValue(1);
  const shine = useSharedValue(0);

  useEffect(() => {
    if (width <= 0) return;
    const travel = width / 2 + BAND;
    shine.value = -travel;
    shine.value = withRepeat(
      withSequence(
        withTiming(travel, { duration: 800, easing: Easing.inOut(Easing.quad) }), // sweep across
        withTiming(travel, { duration: 900 }), // brief rest off-screen right
        withTiming(-travel, { duration: 0 }), // reset to left
        withTiming(-travel, { duration: 250 }), // short rest before next sweep
      ),
      -1,
      false,
    );
  }, [width]);

  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const shineStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shine.value }, { rotate: '18deg' }],
  }));

  return (
    <AnimatedPressable
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      onPressIn={() => {
        scale.value = withTiming(0.97, { duration: 80 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 12, stiffness: 220 });
      }}
      onPress={() => {
        hapticsLight();
        onPress();
      }}
      style={[styles.button, { backgroundColor: palette.accent }, pressStyle]}
    >
      {width > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.band,
            { left: (width - BAND) / 2, width: BAND },
            shineStyle,
          ]}
        >
          <LinearGradient
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.35)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}

      <Share2 size={18} color="#fff" strokeWidth={2.4} />
      <Text style={styles.text}>{label}</Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: H,
    borderRadius: RADIUS,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    overflow: 'hidden',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.18,
          shadowRadius: 8,
        }
      : { elevation: 4 }),
  },
  band: {
    position: 'absolute',
    top: (H - BAND_H) / 2,
    height: BAND_H,
  },
  text: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
