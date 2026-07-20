import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import type { LocationData } from '@/lib/location';

const LIVE_GREEN = '#22C55E';
const MANUAL_YELLOW = '#EAB308';

function formatAgo(ms: number | null): string {
  if (!ms) return '';
  const diff = Date.now() - ms;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}

interface Props {
  location: LocationData | null;
  /** True only when location permission is currently granted and the fix is from
   *  GPS — i.e. genuinely live, not a stale "Allow Once" location. */
  live: boolean;
  /** When the manual location was last confirmed (ms), for the "updated" line. */
  manualAt: number | null;
  onPress: () => void;
}

// Top-right status chip: shows whether the Qibla is using live device location
// (green, glowing) or a manually-entered one (yellow, with when it was set).
// Tapping it opens the location chooser.
export function LocationPill({ location, live, manualAt, onPress }: Props) {
  const { palette } = useTheme();
  const isDark = palette.scheme === 'dark';

  // Pulsing glow behind the dot, only while live.
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (live) {
      pulse.value = 0;
      pulse.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.ease) }), -1, true);
    } else {
      pulse.value = 0;
    }
  }, [live, pulse]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.15 + pulse.value * 0.45,
    transform: [{ scale: 1 + pulse.value * 1.1 }],
  }));

  const dotColor = location ? (live ? LIVE_GREEN : MANUAL_YELLOW) : palette.textDim;
  const primary = location?.label ?? 'Set location';
  const secondary = !location
    ? 'Tap to set'
    : live
      ? 'Live location'
      : location.source === 'manual'
        ? `Manual${manualAt ? ` · ${formatAgo(manualAt)}` : ''}`
        : 'Saved location';

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: palette.glassBg, borderColor: palette.glassBorder },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.dotWrap}>
        {live ? (
          <Animated.View style={[styles.glow, { backgroundColor: LIVE_GREEN }, glowStyle]} />
        ) : null}
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
      </View>
      <View style={styles.textCol}>
        <Text numberOfLines={1} style={[styles.primary, { color: palette.textDark }]}>
          {primary}
        </Text>
        <Text numberOfLines={1} style={[styles.secondary, { color: isDark ? palette.textDim : palette.textMid }]}>
          {secondary}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 10,
    paddingRight: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 190,
  },
  pressed: { opacity: 0.7 },
  dotWrap: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glow: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  textCol: {
    flexShrink: 1,
  },
  primary: {
    fontSize: 13,
    fontWeight: '700',
  },
  secondary: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
});
