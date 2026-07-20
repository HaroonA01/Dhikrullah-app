import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { MapPin, X } from 'lucide-react-native';
import { useTheme } from '@/context/ThemeContext';
import { PrimaryButton } from '@/components/onboarding/PrimaryButton';

interface Props {
  busy: boolean;
  error: string | null;
  onDevice: () => void;
  onManual: () => void;
  /** When set, the gate is dismissible (backdrop tap + close button). Omit for
   *  the initial blocking gate where a location must be chosen. */
  onClose?: () => void;
}

// Blocking overlay shown when we don't have a usable location for the Qibla.
// Rendered as an absolute-fill view (not a Modal) so it covers only the Qibla
// page and cannot be dismissed without choosing an option.
export function QiblaGate({ busy, error, onDevice, onManual, onClose }: Props) {
  const { palette } = useTheme();
  const isDark = palette.scheme === 'dark';
  const cardBg = isDark ? palette.bgMid : '#FFFFFF';

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      style={[styles.overlay, { backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.35)' }]}
    >
      {onClose ? <Pressable style={StyleSheet.absoluteFill} onPress={onClose} /> : null}
      <Pressable style={[styles.card, { backgroundColor: cardBg }]} onPress={() => {}}>
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.cardBorder, { borderColor: palette.glassBorder }]}
        />
        {onClose ? (
          <Pressable style={styles.close} onPress={onClose} hitSlop={10}>
            <X size={20} color={palette.textMid} strokeWidth={2} />
          </Pressable>
        ) : null}
        <View style={[styles.iconWrap, { backgroundColor: palette.accentLight }]}>
          <MapPin size={28} color={palette.accent} strokeWidth={2} />
        </View>
        <Text style={[styles.title, { color: palette.textDark }]}>Set your location</Text>
        <Text style={[styles.body, { color: palette.textMid }]}>
          We need your location to point you accurately towards the Qibla.
        </Text>

        {error ? (
          <Text style={[styles.error, { color: '#D9534F' }]}>{error}</Text>
        ) : null}

        <View style={styles.actions}>
          <PrimaryButton label="Use device location" onPress={onDevice} loading={busy} />
          <View style={styles.gap} />
          <PrimaryButton label="Enter city manually" onPress={onManual} variant="outline" />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    zIndex: 50,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    overflow: 'hidden',
  },
  cardBorder: {
    borderWidth: 1,
    borderRadius: 24,
  },
  close: {
    position: 'absolute',
    top: 12,
    right: 12,
    padding: 4,
    zIndex: 2,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    fontSize: 21,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  body: {
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 18,
  },
  error: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 14,
  },
  actions: {
    width: '100%',
  },
  gap: {
    height: 10,
  },
});
