import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import * as Location from 'expo-location';
import {
  Easing,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { ArrowLeft, ArrowRight, Compass } from 'lucide-react-native';
import { GradientBackground } from '@/components/GradientBackground';
import { GeometricPattern } from '@/components/GeometricPattern';
import { QiblaGate } from '@/components/qibla/QiblaGate';
import { LocationPill } from '@/components/qibla/LocationPill';
import { CitySearchModal } from '@/components/CitySearchModal';
import { PrimaryButton } from '@/components/onboarding/PrimaryButton';
import { ArcProgress } from '@/components/qibla/variants/ArcProgress';
import { QiblaHalo } from '@/components/qibla/QiblaHalo';
import { useTheme } from '@/context/ThemeContext';
import { usePrefs } from '@/context/PrefsContext';
import { getMeta, setMeta } from '@/db/queries';
import { requestDeviceLocation, type LocationData } from '@/lib/location';
import { angleDelta, cardinal, qiblaBearing } from '@/lib/qibla';
import { hapticsLong } from '@/lib/haptics';

const META_QIBLA_MANUAL_AT = 'qibla_manual_confirmed_at';
const MANUAL_TTL_MS = 24 * 60 * 60 * 1000; // re-prompt manual users after 24h

const ALIGN = 3; // degrees: within this = "Facing the Qibla"
const HAPTIC_REARM = 15; // must move this far out before it can buzz again

export default function QiblaScreen() {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { location, setLocation } = usePrefs();
  const isFocused = useIsFocused();

  const LOOSE = Math.min(width - 40, 380);

  const [gateOpen, setGateOpen] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [hasCompass, setHasCompass] = useState<boolean | null>(null);
  const [manualAt, setManualAt] = useState<number | null>(null);
  // Live OS permission state — not the stored location.source, which can be a
  // stale 'gps' from an "Allow Once" grant that has since expired.
  const [permGranted, setPermGranted] = useState<boolean | null>(null);
  // True-north lock: the Qibla bearing is true-north referenced, so the live
  // needle must use the device's TRUE heading. Magnetic heading alone is off by
  // the local declination — never shown as a live needle.
  const [trueNorth, setTrueNorth] = useState(false);
  // Sensor emits but can't resolve true north (e.g. Android without location) —
  // fall back to the accurate static bearing rather than a magnetic needle.
  const [magOnly, setMagOnly] = useState(false);
  const [lowAccuracy, setLowAccuracy] = useState(false);
  const [status, setStatus] = useState<{ aligned: boolean; abs: number; right: boolean }>(
    { aligned: false, abs: 0, right: true },
  );

  const bearing = location ? qiblaBearing(location.lat, location.lon) : null;

  const headingSV = useSharedValue(0);
  const qiblaSV = useSharedValue(0);
  const continuous = useRef<number | null>(null);
  const lastRaw = useRef<number | null>(null);
  const hapticFired = useRef(false);

  useEffect(() => {
    if (bearing != null) qiblaSV.value = bearing;
  }, [bearing]);

  // ── Resolve location whenever the page gains focus ────────────────────────
  const resolve = useCallback(async () => {
    setGateError(null);
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      setPermGranted(perm.granted);
      if (perm.granted) {
        const fresh = await requestDeviceLocation();
        if (fresh) {
          setLocation(fresh);
          setManualAt(null);
          setGateOpen(false);
          return;
        }
      }
    } catch {
      // fall through to cached / gate
    }

    if (location) {
      if (location.source === 'manual') {
        const ts = await getMeta(META_QIBLA_MANUAL_AT);
        setManualAt(ts ? Number(ts) : null);
        const age = ts ? Date.now() - Number(ts) : Infinity;
        if (age > MANUAL_TTL_MS) {
          setGateOpen(true);
          return;
        }
      } else {
        setManualAt(null);
      }
      setGateOpen(false);
      return;
    }
    setGateOpen(true);
  }, [location, setLocation]);

  // Run once per focus. Keep it off `resolve`'s identity — resolve calls
  // setLocation, which would recreate resolve and re-trigger the focus effect
  // in a loop (spamming GPS + resetting the alignment latch).
  const resolveRef = useRef(resolve);
  resolveRef.current = resolve;
  useFocusEffect(
    useCallback(() => {
      resolveRef.current();
    }, []),
  );

  // ── Live compass heading ──────────────────────────────────────────────────
  useEffect(() => {
    // Only run the compass while the Qibla page is actually on screen — the tab
    // stays mounted when you switch tabs, so without this it would keep tracking
    // heading and buzzing in the background.
    if (!isFocused || gateOpen || bearing == null) return;

    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    let got = false;
    let gotTrue = false;

    const start = async () => {
      try {
        sub = await Location.watchHeadingAsync((h) => {
          if (cancelled) return;
          got = true;
          setHasCompass(true);

          // Magnetometer calibration: `accuracy` is a normalised 0–3 level on
          // both platforms (3 high … 0 none). Warn when it's poor (0–1) so the
          // user can recalibrate with a figure-8.
          setLowAccuracy(h.accuracy >= 0 && h.accuracy <= 1);

          // Only ever steer with TRUE heading — the Qibla bearing is true-north
          // referenced, so magnetic heading would be off by the local declination.
          if (h.trueHeading == null || h.trueHeading < 0 || Number.isNaN(h.trueHeading)) {
            return; // magnetic-only reading; ignored for the live needle
          }
          const hdg = h.trueHeading;
          if (!gotTrue) {
            gotTrue = true;
            setTrueNorth(true);
            setMagOnly(false);
          }

          // Accumulate an unwrapped heading; reanimated interpolates to it.
          if (continuous.current == null || lastRaw.current == null) {
            continuous.current = hdg;
          } else {
            continuous.current += angleDelta(hdg, lastRaw.current);
          }
          lastRaw.current = hdg;
          headingSV.value = withTiming(continuous.current, { duration: 140, easing: Easing.linear });

          const err = angleDelta(bearing, continuous.current);
          const abs = Math.abs(err);
          const nowAligned = abs <= ALIGN;

          // One long buzz the instant you cross onto the Qibla. It won't fire
          // again until you swing at least HAPTIC_REARM° away and come back.
          if (nowAligned) {
            if (!hapticFired.current) {
              hapticsLong();
              hapticFired.current = true;
            }
          } else if (abs > HAPTIC_REARM) {
            hapticFired.current = false;
          }

          setStatus((s) => {
            const next = { aligned: nowAligned, abs, right: err > 0 };
            if (s.aligned === next.aligned && Math.round(s.abs) === Math.round(next.abs) && s.right === next.right) {
              return s;
            }
            return next;
          });
        });
      } catch {
        if (!cancelled) setHasCompass(false);
      }
      // No reading at all within 3s → no usable compass sensor.
      setTimeout(() => {
        if (!got && !cancelled) setHasCompass(false);
      }, 3000);
      // Sensor works but never resolved true north (e.g. Android with no
      // location permission → no declination) → use the static bearing instead.
      setTimeout(() => {
        if (got && !gotTrue && !cancelled) setMagOnly(true);
      }, 3500);
    };
    start();

    return () => {
      cancelled = true;
      sub?.remove();
      continuous.current = null;
      lastRaw.current = null;
      hapticFired.current = false;
      setTrueNorth(false);
      setMagOnly(false);
      setLowAccuracy(false);
    };
    // Keyed on `bearing` (a stable number), not the location object, so a
    // same-coords refresh doesn't churn the subscription / reset the latch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, gateOpen, bearing]);

  // ── Gate actions ──────────────────────────────────────────────────────────
  const onDevice = async () => {
    setBusy(true);
    setGateError(null);
    try {
      const loc = await requestDeviceLocation();
      if (loc) {
        setLocation(loc);
        setManualAt(null);
        setPermGranted(true);
        setGateOpen(false);
      } else {
        setPermGranted(false);
        setGateError('Location permission denied. Enable it in Settings, or enter your city.');
      }
    } catch {
      setGateError('Could not get your location. Try entering your city.');
    } finally {
      setBusy(false);
    }
  };

  const onManualPick = async (loc: LocationData) => {
    const now = Date.now();
    setLocation(loc);
    setManualAt(now);
    await setMeta(META_QIBLA_MANUAL_AT, String(now));
    setCityOpen(false);
    setGateOpen(false);
  };

  // Mount the compass as soon as we have a bearing (avoids a blank flash on
  // entry); hide it only once we know there's no usable compass or no true
  // north. The needle itself is driven purely by TRUE readings in the heading
  // effect, so it stays still (never magnetic-biased) until true north arrives.
  const showCompass =
    location != null && bearing != null && hasCompass !== false && !magOnly;

  return (
    <View style={styles.root}>
      <GradientBackground />
      <GeometricPattern />

      {showCompass && (
        <QiblaHalo
          width={width}
          height={height}
          palette={palette}
          headingSV={headingSV}
          qiblaSV={qiblaSV}
        />
      )}

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerLeft}>
          <Text style={[styles.wordmark, { color: palette.accent }]}>Dhikrullah</Text>
          <Text style={[styles.title, { color: palette.textDark }]}>Qibla</Text>
        </View>
        <LocationPill
          location={location}
          live={permGranted === true && location?.source === 'gps'}
          manualAt={manualAt}
          onPress={() => setGateOpen(true)}
        />
      </View>

      <View style={[styles.content, { paddingBottom: insets.bottom + 100 }]}>
        {location && bearing != null && (hasCompass === false || magOnly) ? (
          <View style={styles.unavailable}>
            <View style={[styles.unavailIcon, { backgroundColor: palette.accentLight }]}>
              <Compass size={40} color={palette.accent} strokeWidth={1.5} />
            </View>
            {permGranted !== true ? (
              <>
                <Text style={[styles.unavailTitle, { color: palette.textDark }]}>Live compass needs location</Text>
                <Text style={[styles.unavailBody, { color: palette.textMid }]}>
                  The live compass needs location access to point to true north. Until
                  then, here&apos;s the Qibla direction from your set location.
                </Text>
              </>
            ) : hasCompass === false ? (
              <>
                <Text style={[styles.unavailTitle, { color: palette.textDark }]}>Compass unavailable</Text>
                <Text style={[styles.unavailBody, { color: palette.textMid }]}>
                  This device doesn&apos;t have a working compass, so the live direction
                  can&apos;t be shown. Here&apos;s the Qibla direction from your location.
                </Text>
              </>
            ) : (
              <>
                <Text style={[styles.unavailTitle, { color: palette.textDark }]}>Can&apos;t find true north</Text>
                <Text style={[styles.unavailBody, { color: palette.textMid }]}>
                  Your compass can&apos;t determine true north right now, so the live
                  direction isn&apos;t reliable. Here&apos;s the Qibla direction from your location.
                </Text>
              </>
            )}
            <Text style={[styles.staticBearing, { color: palette.textDark }]}>
              Qibla {Math.round(bearing)}° {cardinal(bearing)}
            </Text>
            {location.label ? (
              <Text style={[styles.statusSub, { color: palette.textMid }]}>{location.label}</Text>
            ) : null}
            {permGranted !== true ? (
              <View style={styles.enableBtn}>
                <PrimaryButton label="Enable location" onPress={onDevice} loading={busy} />
                {gateError ? (
                  <Text style={[styles.enableError, { color: '#D9534F' }]}>{gateError}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : showCompass ? (
          <>
            <ArcProgress
              size={LOOSE}
              headingSV={headingSV}
              qiblaSV={qiblaSV}
              palette={palette}
              aligned={status.aligned}
            />
            <View style={styles.statusWrap}>
              <View style={styles.statusMainRow}>
                {trueNorth && !status.aligned && !status.right && (
                  <ArrowLeft size={20} color={palette.textDark} strokeWidth={2.5} />
                )}
                <Text style={[styles.statusMain, { color: status.aligned ? palette.accent : palette.textDark }]}>
                  {!trueNorth
                    ? 'Finding true north…'
                    : status.aligned
                      ? 'Facing the Qibla'
                      : `${Math.round(status.abs)}°  ·  turn ${status.right ? 'right' : 'left'}`}
                </Text>
                {trueNorth && !status.aligned && status.right && (
                  <ArrowRight size={20} color={palette.textDark} strokeWidth={2.5} />
                )}
              </View>
              <Text style={[styles.statusSub, { color: palette.textMid }]}>
                Qibla {bearing != null ? Math.round(bearing) : 0}° {bearing != null ? cardinal(bearing) : ''}
                {location.label ? `  ·  ${location.label}` : ''}
              </Text>
              {lowAccuracy ? (
                <Text style={[styles.calibrate, { color: '#C7891F' }]}>
                  Compass needs calibrating — move your phone in a figure-8
                </Text>
              ) : null}
            </View>
          </>
        ) : (
          <View style={styles.unavailable} />
        )}
      </View>


      {gateOpen && (
        <QiblaGate
          busy={busy}
          error={gateError}
          onDevice={onDevice}
          onManual={() => setCityOpen(true)}
          onClose={location ? () => setGateOpen(false) : undefined}
        />
      )}

      <CitySearchModal visible={cityOpen} onSelect={onManualPick} onClose={() => setCityOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerLeft: { flexShrink: 1 },
  wordmark: { fontSize: 12, letterSpacing: 1.5, fontWeight: '600', opacity: 0.8 },
  title: { fontSize: 26, fontWeight: '700', marginTop: 2 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 },
  statusWrap: { alignItems: 'center', gap: 4 },
  statusMainRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusMain: { fontSize: 22, fontWeight: '700', letterSpacing: -0.2 },
  statusSub: { fontSize: 13.5, fontWeight: '500' },
  calibrate: { fontSize: 12.5, fontWeight: '600', textAlign: 'center', marginTop: 6 },
  unavailable: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 36, gap: 12 },
  unavailIcon: {
    width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 6,
  },
  unavailTitle: { fontSize: 19, fontWeight: '700' },
  unavailBody: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  staticBearing: { fontSize: 22, fontWeight: '700', letterSpacing: -0.2, marginTop: 4 },
  enableBtn: { alignSelf: 'stretch', marginTop: 8 },
  enableError: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 10 },
});
