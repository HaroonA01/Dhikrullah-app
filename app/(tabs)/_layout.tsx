import { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Tabs } from 'expo-router';
import { Home, BarChart2, Settings, Heart, Compass } from 'lucide-react-native';
import { useTheme } from '@/context/ThemeContext';
import type { Palette } from '@/constants/themes';
import { usePrefs } from '@/context/PrefsContext';
import { homeEvents } from '@/lib/homeEvents';
import { getMeta, setMeta } from '@/db/queries';
import { FridayShareModal } from '@/components/FridayShareModal';
import { WhatsNewModal } from '@/components/WhatsNewModal';
import {
  META_KEY_QIBLA_BADGE_SEEN,
  META_KEY_WHATS_NEW_SEEN,
  WHATS_NEW_VERSION,
} from '@/constants/whatsNew';

// ─── Friday Share Prompt ───────────────────────────────────────────────────
//
// TEST MODE: when true, modal shows on every tabs mount / foreground for
// visual iteration. Flip to false to enable production behaviour: only show
// once per Friday at or after 12:00 local time.
const FRIDAY_SHARE_TEST_MODE = false;

const FRIDAY = 5;
const NOON_HOUR = 12;
const META_KEY_LAST_FRIDAY_SHARE = 'last_friday_share_date';
const META_KEY_APP_FIRST_OPEN_DATE = 'app_first_open_date';

function localDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shouldShowFridayShare(
  now: Date,
  lastShownISO: string | null,
  firstOpenISO: string | null,
): boolean {
  if (FRIDAY_SHARE_TEST_MODE) return true;
  if (now.getDay() !== FRIDAY) return false;
  if (now.getHours() < NOON_HOUR) return false;
  // Suppress on the very first day the user opens the app — even if that day is Friday.
  if (firstOpenISO !== null && firstOpenISO === localDateISO(now)) return false;
  return lastShownISO !== localDateISO(now);
}

// Small pulsing "New" pill that floats over the Qibla tab icon.
function QiblaNewBadge({ palette }: { palette: Palette }) {
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(1, { duration: 850, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [pulse]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.value * 0.1 }] }));
  return (
    <Animated.View
      style={[styles.newBadge, { backgroundColor: palette.accent, borderColor: palette.bgMid }, style]}
    >
      <Text style={styles.newText} numberOfLines={1} allowFontScaling={false}>
        New
      </Text>
    </Animated.View>
  );
}

function PromptScheduler() {
  const { locationPromptShown } = usePrefs();
  const [open, setOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);

  useEffect(() => {
    // Don't show any prompts while first-launch onboarding is in progress
    if (!locationPromptShown) return;

    let cancelled = false;

    const check = async () => {
      try {
        const [last, firstOpenExisting, whatsNewSeen] = await Promise.all([
          getMeta(META_KEY_LAST_FRIDAY_SHARE),
          getMeta(META_KEY_APP_FIRST_OPEN_DATE),
          getMeta(META_KEY_WHATS_NEW_SEEN),
        ]);
        if (cancelled) return;
        const now = new Date();
        const todayISO = localDateISO(now);
        // Stamp first-open date once, so we can suppress Friday modal if today *is* that day.
        let firstOpen = firstOpenExisting;
        if (firstOpen === null) {
          firstOpen = todayISO;
          await setMeta(META_KEY_APP_FIRST_OPEN_DATE, firstOpen);
        }
        // "What's New" takes priority: if there's an unseen update, show it and
        // suppress the Friday share on this pass so the two never stack.
        if (whatsNewSeen !== WHATS_NEW_VERSION) {
          setWhatsNewOpen(true);
          await setMeta(META_KEY_WHATS_NEW_SEEN, WHATS_NEW_VERSION);
          return;
        }
        if (shouldShowFridayShare(now, last, firstOpen)) {
          setOpen(true);
          if (!FRIDAY_SHARE_TEST_MODE) {
            await setMeta(META_KEY_LAST_FRIDAY_SHARE, todayISO);
          }
        }
      } catch {
        // db not ready — silently skip this tick
      }
    };

    check();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [locationPromptShown]);

  // Only mount modals when actually showing — a permanent <Modal visible=false>
  // in the tree can confuse the iOS modal presentation queue.
  return (
    <>
      {whatsNewOpen && <WhatsNewModal visible onClose={() => setWhatsNewOpen(false)} />}
      {open && <FridayShareModal visible onClose={() => setOpen(false)} />}
    </>
  );
}

export default function TabsLayout() {
  const { palette } = useTheme();
  const isDark = palette.scheme === 'dark';

  // "New" bubble on the Qibla tab — shown until the user taps the tab once.
  const [qiblaBadge, setQiblaBadge] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getMeta(META_KEY_QIBLA_BADGE_SEEN)
      .then((v) => {
        if (!cancelled && v !== '1') setQiblaBadge(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const dismissQiblaBadge = () => {
    if (!qiblaBadge) return;
    setQiblaBadge(false);
    setMeta(META_KEY_QIBLA_BADGE_SEEN, '1').catch(() => {});
  };

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: palette.bgMid,
            borderTopColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
            borderTopWidth: 1,
            position: 'absolute',
          },
          tabBarActiveTintColor: palette.accent,
          tabBarInactiveTintColor: palette.textDim,
          tabBarLabelStyle: { fontSize: 11, fontWeight: '500' },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color, size }) => <Home size={size} color={color} strokeWidth={1.5} />,
          }}
          listeners={({ navigation }) => ({
            tabPress: () => {
              if (navigation.isFocused()) homeEvents.collapse();
            },
          })}
        />
        <Tabs.Screen
          name="favourites"
          options={{
            title: 'Favourites',
            tabBarIcon: ({ color, size }) => <Heart size={size} color={color} strokeWidth={1.5} />,
          }}
        />
        <Tabs.Screen
          name="stats"
          options={{
            title: 'Stats',
            tabBarIcon: ({ color, size }) => <BarChart2 size={size} color={color} strokeWidth={1.5} />,
          }}
        />
        <Tabs.Screen
          name="qibla"
          options={{
            title: 'Qibla',
            tabBarIcon: ({ color, size }) => (
              <View style={styles.qiblaIconWrap}>
                <Compass size={size} color={color} strokeWidth={1.5} />
                {qiblaBadge && <QiblaNewBadge palette={palette} />}
              </View>
            ),
          }}
          listeners={{ tabPress: dismissQiblaBadge }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Settings',
            tabBarIcon: ({ color, size }) => <Settings size={size} color={color} strokeWidth={1.5} />,
          }}
        />
      </Tabs>
      <PromptScheduler />
    </>
  );
}

const styles = StyleSheet.create({
  qiblaIconWrap: {
    // Let the "New" pill overflow above/right of the icon.
    overflow: 'visible',
  },
  newBadge: {
    position: 'absolute',
    top: -11,
    left: '50%',
    marginLeft: -8, // shift the 32-wide pill to sit up-and-right of the icon
    width: 32,
    height: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7.5,
    borderWidth: 1.5,
  },
  newText: {
    color: '#FFF',
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
});
