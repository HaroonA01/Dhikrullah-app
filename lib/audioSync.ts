import { useSyncExternalStore } from 'react';

// Live playback position of the recitation audio, shared from the AudioButton
// (which owns the player) to the text renderer so the current word can be
// highlighted.
export interface AudioSyncState {
  /** id of the dhikr whose recitation is currently playing, or null. */
  dhikrId: string | null;
  positionMs: number;
  playing: boolean;
}

let state: AudioSyncState = { dhikrId: null, positionMs: 0, playing: false };
const listeners = new Set<() => void>();

export const audioSync = {
  get: (): AudioSyncState => state,
  update: (next: Partial<AudioSyncState>): void => {
    const merged = { ...state, ...next };
    if (
      merged.dhikrId === state.dhikrId &&
      merged.playing === state.playing &&
      merged.positionMs === state.positionMs
    ) {
      return;
    }
    state = merged;
    listeners.forEach((l) => l());
  },
  stop: (): void => {
    if (!state.playing && state.dhikrId === null) return;
    state = { dhikrId: null, positionMs: 0, playing: false };
    listeners.forEach((l) => l());
  },
  subscribe: (cb: () => void): (() => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
};

export function useAudioSync(): AudioSyncState {
  return useSyncExternalStore(audioSync.subscribe, audioSync.get);
}
