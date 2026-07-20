import { AppState } from 'react-native';

// Timestamp (ms) of when the app most recently became active (foreground).
// Used to clamp elapsed-time crediting so a background gap is never counted —
// e.g. opening a dhikr page from a notification after the app was suspended
// must not credit the whole suspension to whatever screen was last focused.
let epoch = Date.now();

AppState.addEventListener('change', (state) => {
  if (state === 'active') epoch = Date.now();
});

export const foregroundEpoch = (): number => epoch;
