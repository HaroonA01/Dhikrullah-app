import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Text,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type TextLayoutEventData,
  type TextStyle,
} from 'react-native';
import { useAudioSync } from '@/lib/audioSync';
import { activeGroup, type WordKind } from '@/lib/audioTimings';

/** Pixel band (within the scroll content) of the words currently highlighted. */
export interface ActiveBand {
  top: number;
  bottom: number;
}

interface Props {
  text: string;
  /** This dhikr's id — must match the one currently playing to highlight. */
  dhikrId: string;
  /** audioFilename of this dhikr's recitation (the timing key). */
  audioKey: string | null | undefined;
  /** Colour of the words currently being recited. */
  accentColor: string;
  style: StyleProp<TextStyle>;
  /** which timeline to use: Arabic or transliteration. */
  kind: WordKind;
  /** Optional background tint behind the recited words (light mode uses a lighter
   *  theme colour so the highlight is easier to read); undefined = none. */
  highlightBg?: string;
  /** When false, render as plain text with no highlighting (user preference). */
  enabled?: boolean;
  /** Reports the measured pixel band of the highlighted words (or null), so the
   *  pager can auto-scroll against the word's real position, not an estimate. */
  onActiveBand?: (band: ActiveBand | null) => void;
}

// Renders text as tokens and tints the group of words currently being recited
// (a few at a time), driven by the shared normal-audio playback position. Reads
// like a plain <Text> when nothing is playing. Also measures where the active
// words actually sit (via onTextLayout) and reports it upward.
export function HighlightedText({ text, dhikrId, audioKey, accentColor, style, kind, highlightBg, enabled = true, onActiveBand }: Props) {
  const sync = useAudioSync();
  const playing = enabled && sync.playing && sync.dhikrId === dhikrId;
  const range = playing ? activeGroup(audioKey, kind, sync.positionMs) : null;

  const tokens = text.split(/(\s+)/);
  let wordIdx = -1;

  // Character offset where each word token starts — maps a word index to a
  // position in the string, which onTextLayout's lines can be searched by.
  const wordCharStart = useMemo(() => {
    const arr: number[] = [];
    let cum = 0;
    for (const t of text.split(/(\s+)/)) {
      if (t !== '' && !/^\s+$/.test(t)) arr.push(cum);
      cum += t.length;
    }
    return arr;
  }, [text]);

  const [lines, setLines] = useState<TextLayoutEventData['lines'] | null>(null);
  const [textTop, setTextTop] = useState<number | null>(null);

  // Which visual line a character offset falls on (-1 if not measured yet).
  const lineIndexAt = (ch: number) => {
    if (!lines) return -1;
    let cum = 0;
    for (let i = 0; i < lines.length; i++) {
      if (ch < cum + lines[i].text.length) return i;
      cum += lines[i].text.length;
    }
    return lines.length - 1;
  };
  const cbRef = useRef(onActiveBand);
  cbRef.current = onActiveBand;

  const rStart = range?.start ?? -1;
  const rEnd = range?.end ?? -1;

  useEffect(() => {
    const cb = cbRef.current;
    if (!cb) return;
    if (rStart < 0 || !lines || lines.length === 0 || textTop == null) {
      cb(null);
      return;
    }
    const lineAt = (ch: number) => {
      let cum = 0;
      for (let i = 0; i < lines.length; i++) {
        if (ch < cum + lines[i].text.length) return i;
        cum += lines[i].text.length;
      }
      return lines.length - 1;
    };
    const first = lineAt(wordCharStart[rStart] ?? 0);
    const last = lineAt(wordCharStart[Math.max(rStart, rEnd - 1)] ?? 0);
    cb({
      top: textTop + lines[first].y,
      bottom: textTop + lines[last].y + lines[last].height,
    });
  }, [rStart, rEnd, lines, textTop, wordCharStart]);

  const onLayout = (e: LayoutChangeEvent) => setTextTop(e.nativeEvent.layout.y);
  const onTextLayout = (e: NativeSyntheticEvent<TextLayoutEventData>) => setLines(e.nativeEvent.lines);

  return (
    <Text style={style} maxFontSizeMultiplier={0} onLayout={onLayout} onTextLayout={onTextLayout}>
      {tokens.map((tok, i) => {
        if (tok === '') return tok;
        if (/^\s+$/.test(tok)) {
          // A space between two highlighted words: extend the background across
          // it so the highlight reads as one continuous block — but only when
          // both words are on the same visual line, so a wrapped space doesn't
          // stretch the tint to the line edge.
          if (range && highlightBg && wordIdx >= range.start && wordIdx < range.end - 1) {
            const a = lineIndexAt(wordCharStart[wordIdx] ?? 0);
            const b = lineIndexAt(wordCharStart[wordIdx + 1] ?? 0);
            const sameLine = a < 0 || b < 0 || a === b;
            if (sameLine) {
              return (
                <Text key={i} style={{ backgroundColor: highlightBg }}>
                  {tok}
                </Text>
              );
            }
          }
          return tok;
        }
        wordIdx += 1;
        if (range && wordIdx >= range.start && wordIdx < range.end) {
          return (
            <Text key={i} style={highlightBg ? { color: accentColor, backgroundColor: highlightBg } : { color: accentColor }}>
              {tok}
            </Text>
          );
        }
        return tok;
      })}
    </Text>
  );
}
