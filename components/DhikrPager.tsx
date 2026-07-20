import { RefObject, useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import PagerView from 'react-native-pager-view';
import { Dhikr } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { usePrefs } from '@/context/PrefsContext';
import { ARABIC_FONTS, ENGLISH_FONTS, ARABIC_SIZE, TRANSLIT_SIZE, TRANSLATION_SIZE } from '@/lib/fonts';
import { HighlightedText, type ActiveBand } from '@/components/HighlightedText';
import { audioSync } from '@/lib/audioSync';
import { playbackFraction, timelineEnd, type WordKind } from '@/lib/audioTimings';
import { PageDots } from './PageDots';

type Triple = [number, number, number];

// Auto-scroll aims to keep the recited word around SCROLL_CENTER down the
// viewport. Baseline speed is the whole text traversed over the recitation; the
// speed multiplier scales continuously with how far down the word currently sits
// (word screen position / centre position) — so it slows toward a stop as the
// word nears the top and eases faster, up to SCROLL_MAX_MULT, when it lags low.
// Both the centre (× viewport height) and the word position (× content height)
// are measured, so this adapts to screen size and text size.
// Speed zones by how far down the highlighted word sits in the viewport:
//  - above SCROLL_CENTER: slow, ramping from the floor up to the baseline rate;
//  - between SCROLL_CENTER and SCROLL_SPEED_FROM: constant baseline (no speed-up);
//  - below SCROLL_SPEED_FROM: gradually speed up (only when the word nears the
//    bottom) toward SCROLL_MAX_MULT so it's caught before leaving the screen.
const SCROLL_CENTER = 0.4;
const SCROLL_SPEED_FROM = 0.75;
const SCROLL_MAX_MULT = 1.5;
// Speed floor: the scroll never fully stops mid-recitation — even when the word
// rides high it keeps creeping at this fraction of the baseline rate (only the
// opening hold and the end of the text bring it to a rest).
const SCROLL_MIN_MULT = 0.2;
// Stay pinned to the top until the recited word reaches this far down the first
// view, so the opening line is read fully before anything scrolls.
const SCROLL_START_AT = 0.5;
// Per-frame easing used to glide the highlight back to centre when playback
// resumes after a pause.
const RECENTER_EASE = 0.15;
// Per-frame easing of the scroll *velocity* toward its target, so speed changes
// ramp in gradually instead of snapping when the highlight jumps to a new line.
const SCROLL_VEL_EASE = 0.08;

export function DhikrPager({
  dhikr,
  dotsRef,
  forceChevron = false,
  onSwipe,
}: {
  dhikr: Dhikr;
  dotsRef?: RefObject<View | null>;
  // Force the active page's dot to show the "more below" chevron regardless of
  // overflow — used by the tutorial to demonstrate the indicator.
  forceChevron?: boolean;
  // Fired when the user changes page (horizontal swipe) — the tutorial uses
  // this to dismiss the swipe hint once the user has swiped.
  onSwipe?: () => void;
}) {
  const { palette, isDark } = useTheme();
  const { arabicFont, englishFont, arabicTextSize, englishTextSize, highlightEnabled, autoScrollEnabled, audioSpeed } = usePrefs();
  // Light mode gets a lighter theme-coloured background behind the recited words
  // for readability; dark mode keeps the accent-coloured text only.
  const highlightBg = isDark ? undefined : palette.accentLight;
  const [page, setPage] = useState(0);
  const lastPageRef = useRef(0);
  // All three pages share the same viewport height; content height differs.
  const [viewH, setViewH] = useState(0);
  const [contentH, setContentH] = useState<Triple>([0, 0, 0]);
  const [scrolled, setScrolled] = useState<[boolean, boolean, boolean]>([false, false, false]);

  const arabicFF = ARABIC_FONTS.find(f => f.id === arabicFont)?.fontFamily ?? undefined;
  const englishFF = ENGLISH_FONTS.find(f => f.id === englishFont)?.fontFamily ?? undefined;

  // --- Auto-scroll while the recitation plays ---------------------------------
  const scrollRefs = [useRef<ScrollView>(null), useRef<ScrollView>(null), useRef<ScrollView>(null)];
  // Latest render values read from inside the rAF loop (avoids stale closures).
  const pageRef = useRef(page); pageRef.current = page;
  const viewHRef = useRef(viewH); viewHRef.current = viewH;
  const contentHRef = useRef(contentH); contentHRef.current = contentH;
  const audioSpeedRef = useRef(audioSpeed); audioSpeedRef.current = audioSpeed;
  // Current scroll offset per page, animated follow position, and the "user
  // grabbed the screen" latch that halts auto-scroll until the next play.
  const offsetRef = useRef<Triple>([0, 0, 0]);
  const followY = useRef(0);
  const scrollVel = useRef(0); // eased scroll velocity (px/ms) for smooth speed changes
  const interrupted = useRef(false);
  // Measured pixel band of the highlighted words per page (ar, tr), from
  // HighlightedText — the real on-screen position the scroll follows.
  const bandRef = useRef<[ActiveBand | null, ActiveBand | null]>([null, null]);

  // Auto-scroll runs off a direct subscription + rAF loop (never re-rendering
  // this component — that churn is what made the scroll choppy). It advances the
  // scroll at a constant baseline speed (whole text over the recitation) and
  // modulates that speed only when the recited word drifts out of a comfortable
  // band: slows (down to a stop) when the word rides too high, eases faster when
  // it lags too low. Velocity-integrated, so motion is always smooth.
  useEffect(() => {
    if (!autoScrollEnabled) return; // auto-scroll disabled in settings
    let raf = 0;
    let running = false;
    let prevActive = false;
    let last = 0;
    let recenter = false;
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      running = false;
    };
    const loop = (now: number) => {
      const s = audioSync.get();
      if (!s.playing || s.dhikrId !== dhikr.id || interrupted.current) {
        stop();
        return;
      }
      const p = pageRef.current;
      const contentH = contentHRef.current[p];
      const viewH = viewHRef.current;
      const max = Math.max(0, contentH - viewH);
      const kind: WordKind = p === 1 ? 'tr' : 'ar';
      const dur = timelineEnd(dhikr.audioFilename, kind);
      const dt = last ? Math.min(64, now - last) : 16;
      last = now;
      if (max > 4 && dur > 0) {
        // Prefer the *measured* pixel band of the highlighted words; fall back to
        // a fraction estimate (translation page, or before the first layout).
        const band = p < 2 ? bandRef.current[p] : null;
        let wordCenterY: number;
        if (band) {
          wordCenterY = (band.top + band.bottom) / 2;
        } else {
          const f = playbackFraction(dhikr.audioFilename, kind, s.positionMs);
          const frac = f >= 0 ? f : Math.min(1, s.positionMs / dur);
          wordCenterY = frac * contentH;
        }
        if (recenter && wordCenterY >= SCROLL_START_AT * viewH) {
          // On resume: glide the recited word back to centre, then hand back to
          // the controller once it's there.
          const target = Math.min(max, Math.max(0, wordCenterY - SCROLL_CENTER * viewH));
          followY.current += (target - followY.current) * RECENTER_EASE;
          scrollRefs[p].current?.scrollTo({ y: followY.current, animated: false });
          if (Math.abs(target - followY.current) < 1.5) recenter = false;
        } else if (wordCenterY >= SCROLL_START_AT * viewH) {
          // Hold at the top until the word passes the halfway mark of the first
          // view — keeps the opening line on screen until it's actually read.
          const wordScreenY = wordCenterY - followY.current;
          const center = SCROLL_CENTER * viewH;
          const speedFrom = SCROLL_SPEED_FROM * viewH;
          // Slow above centre (floored), constant through the middle, and only
          // speed up once the word passes speedFrom near the bottom.
          let mult: number;
          if (wordScreenY < center) {
            mult = Math.max(SCROLL_MIN_MULT, wordScreenY / center);
          } else if (wordScreenY <= speedFrom) {
            mult = 1;
          } else {
            const t = Math.min(1, (wordScreenY - speedFrom) / Math.max(1, viewH - speedFrom));
            mult = 1 + (SCROLL_MAX_MULT - 1) * t;
          }
          // px per ms — the text's descent rate, scaled by playback speed so the
          // scroll keeps pace when the recitation is sped up or slowed down.
          const vBase = (contentH / dur) * audioSpeedRef.current;
          // Ease the actual velocity toward the target so speed ramps smoothly
          // rather than snapping when the highlight jumps to a new line.
          scrollVel.current += (vBase * mult - scrollVel.current) * SCROLL_VEL_EASE;
          const next = followY.current + scrollVel.current * dt;
          followY.current = Math.min(max, Math.max(0, next));
          scrollRefs[p].current?.scrollTo({ y: followY.current, animated: false });
        } else {
          recenter = false; // still in the opening hold — nothing to recentre
        }
      }
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (running) return;
      running = true;
      last = 0;
      scrollVel.current = 0;
      followY.current = offsetRef.current[pageRef.current];
      raf = requestAnimationFrame(loop);
    };
    const onChange = () => {
      const s = audioSync.get();
      const active = s.playing && s.dhikrId === dhikr.id;
      if (active && !prevActive) {
        interrupted.current = false;                 // a fresh play re-arms
        recenter = true;                             // glide the highlight to centre
        start();
      } else if (!active) {
        stop();
      }
      prevActive = active;
    };
    const unsub = audioSync.subscribe(onChange);
    onChange();                                       // handle already-playing
    return () => {
      unsub();
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dhikr.id, dhikr.audioFilename, autoScrollEnabled]);

  // Keep the follow position aligned to the page the user is now on.
  useEffect(() => {
    followY.current = offsetRef.current[page];
  }, [page]);

  const onContentSize = (i: number) => (_w: number, h: number) =>
    setContentH(prev => (prev[i] === h ? prev : (Object.assign([...prev], { [i]: h }) as Triple)));
  const onScrollLayout = (e: LayoutChangeEvent) => setViewH(e.nativeEvent.layout.height);
  const onScroll = (i: number) => (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offsetRef.current[i] = e.nativeEvent.contentOffset.y;
    if (e.nativeEvent.contentOffset.y > 2) {
      setScrolled(prev => (prev[i] ? prev : (Object.assign([...prev], { [i]: true }) as typeof prev)));
    }
  };
  // A finger drag on the active page halts auto-scroll until the next play.
  const onDragStart = (i: number) => () => {
    if (i === pageRef.current) interrupted.current = true;
  };

  // When the visible page overflows and hasn't been scrolled, morph the current
  // page's dot into a "scroll for more" chevron. Reverts once the user scrolls.
  const moreBelow =
    forceChevron || (viewH > 0 && contentH[page] > viewH + 4 && !scrolled[page]);

  return (
    <View style={styles.wrap}>
      <PagerView
        key={dhikr.id}
        style={styles.pager}
        initialPage={0}
        onPageSelected={e => {
          // Read off the synthetic event synchronously (it's pooled/nullified
          // before any async work runs).
          const pos = e.nativeEvent.position;
          if (pos !== lastPageRef.current) onSwipe?.();
          lastPageRef.current = pos;
          setPage(pos);
        }}
      >
        <View key="ar" style={styles.page}>
          <ScrollView
            ref={scrollRefs[0]}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            scrollEventThrottle={16}
            onLayout={onScrollLayout}
            onContentSizeChange={onContentSize(0)}
            onScroll={onScroll(0)}
            onScrollBeginDrag={onDragStart(0)}
          >
            <HighlightedText
              text={dhikr.arabic}
              dhikrId={dhikr.id}
              audioKey={dhikr.audioFilename}
              accentColor={palette.accent}
              kind="ar"
              enabled={highlightEnabled}
              highlightBg={highlightBg}
              onActiveBand={b => { bandRef.current[0] = b; }}
              style={[styles.arabic, { color: palette.textDark, fontSize: ARABIC_SIZE[arabicTextSize], lineHeight: ARABIC_SIZE[arabicTextSize] * 1.6, fontFamily: arabicFF }]}
            />
          </ScrollView>
        </View>
        <View key="tr" style={styles.page}>
          <ScrollView
            ref={scrollRefs[1]}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            scrollEventThrottle={16}
            onContentSizeChange={onContentSize(1)}
            onScroll={onScroll(1)}
            onScrollBeginDrag={onDragStart(1)}
          >
            <HighlightedText
              text={dhikr.transliteration}
              dhikrId={dhikr.id}
              audioKey={dhikr.audioFilename}
              accentColor={palette.accent}
              kind="tr"
              enabled={highlightEnabled}
              highlightBg={highlightBg}
              onActiveBand={b => { bandRef.current[1] = b; }}
              style={[styles.translit, { color: palette.textDark, fontSize: TRANSLIT_SIZE[englishTextSize], fontFamily: englishFF }]}
            />
          </ScrollView>
        </View>
        <View key="en" style={styles.page}>
          <ScrollView
            ref={scrollRefs[2]}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            scrollEventThrottle={16}
            onContentSizeChange={onContentSize(2)}
            onScroll={onScroll(2)}
            onScrollBeginDrag={onDragStart(2)}
          >
            <Text style={[styles.translation, { color: palette.textDark, fontSize: TRANSLATION_SIZE[englishTextSize], lineHeight: TRANSLATION_SIZE[englishTextSize] * 1.5, fontFamily: englishFF }]}>
              {dhikr.translation}
            </Text>
          </ScrollView>
        </View>
      </PagerView>
      <View ref={dotsRef} collapsable={false} style={styles.dotsAnchor}>
        <PageDots count={3} active={page} chevronIndex={moreBelow ? page : null} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', flex: 1 },
  // Hug the dots so the tutorial spotlight traces just the 3 circles, not the
  // full-width row.
  dotsAnchor: { alignSelf: 'center' },
  pager: { flex: 1 },
  page: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    // Pager slot is already inset to the mihrab body width in
    // app/counter/[category].tsx; only a small inner gutter is needed here.
    paddingHorizontal: 12,
    paddingVertical: 16,
  },
  arabic: { textAlign: 'center' },
  translit: { fontStyle: 'italic', fontWeight: '400', textAlign: 'center' },
  translation: { fontWeight: '400', textAlign: 'center' },
});
