import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useTheme } from '@/context/ThemeContext';

interface Props {
  value: number;
  min: number;
  max: number;
  /** Rounding granularity, e.g. 0.1. */
  step: number;
  onChange: (v: number) => void;
  /** Values to label under the track, e.g. [0.5, 1, 2, 3]. */
  ticks?: number[];
  /** Fired when a drag begins/ends — used to freeze an enclosing ScrollView. */
  onSlidingStart?: () => void;
  onSlidingEnd?: () => void;
}

const THUMB = 22;

// Lightweight, dependency-free horizontal slider (drag or tap along the track)
// with tick labels underneath. The thumb tracks the finger continuously; the
// (snapped) value is only reported when it actually changes, so the parent isn't
// re-rendered on every pixel of movement.
export function SpeedSlider({ value, min, max, step, onChange, ticks = [], onSlidingStart, onSlidingEnd }: Props) {
  const { palette } = useTheme();
  const [width, setWidth] = useState(0);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const widthRef = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const startRef = useRef(onSlidingStart);
  startRef.current = onSlidingStart;
  const endRef = useRef(onSlidingEnd);
  endRef.current = onSlidingEnd;
  const lastReported = useRef(value);

  const setFromX = (x: number) => {
    const w = widthRef.current;
    if (w <= 0) return;
    const ratio = Math.min(1, Math.max(0, (x - THUMB / 2) / Math.max(1, w - THUMB)));
    setDragRatio(ratio);
    const raw = min + ratio * (max - min);
    const snapped = Math.min(max, Math.max(min, Math.round(raw / step) * step));
    const rounded = Math.round(snapped * 100) / 100;
    if (rounded !== lastReported.current) {
      lastReported.current = rounded;
      onChangeRef.current(rounded);
    }
  };

  const pan = useRef(
    PanResponder.create({
      // Capture the touch on start so the enclosing ScrollView can't run away
      // with the vertical part of the drag, and never hand it back mid-slide.
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        startRef.current?.();
        setFromX(e.nativeEvent.locationX);
      },
      onPanResponderMove: e => setFromX(e.nativeEvent.locationX),
      onPanResponderRelease: () => {
        setDragRatio(null);
        endRef.current?.();
      },
      onPanResponderTerminate: () => {
        setDragRatio(null);
        endRef.current?.();
      },
    }),
  ).current;

  const onLayout = (e: LayoutChangeEvent) => {
    widthRef.current = e.nativeEvent.layout.width;
    setWidth(e.nativeEvent.layout.width);
  };

  const ratio = dragRatio ?? Math.min(1, Math.max(0, (value - min) / (max - min)));
  const travel = Math.max(0, width - THUMB);
  const thumbLeft = ratio * travel;

  return (
    <View style={styles.outer}>
      <View style={styles.wrap} onLayout={onLayout} {...pan.panHandlers}>
        <View style={[styles.track, { backgroundColor: palette.glassBorder }]}>
          <View style={[styles.fill, { backgroundColor: palette.accent, width: thumbLeft + THUMB / 2 }]} />
        </View>
        <View
          pointerEvents="none"
          style={[styles.thumb, { backgroundColor: palette.accent, borderColor: palette.bgTop, left: thumbLeft }]}
        />
      </View>
      {ticks.length > 0 && width > 0 ? (
        <View style={styles.ticks} pointerEvents="none">
          {ticks.map(t => {
            const r = Math.min(1, Math.max(0, (t - min) / (max - min)));
            return (
              <Text
                key={t}
                style={[
                  styles.tickLabel,
                  { color: palette.textDim, left: THUMB / 2 + r * travel - 16 },
                ]}
              >
                {t % 1 === 0 ? t : t.toFixed(1)}×
              </Text>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: '100%',
  },
  wrap: {
    width: '100%',
    height: THUMB + 12,
    justifyContent: 'center',
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 2,
    top: 6,
  },
  ticks: {
    height: 16,
    marginTop: 2,
  },
  tickLabel: {
    position: 'absolute',
    width: 32,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '500',
  },
});
