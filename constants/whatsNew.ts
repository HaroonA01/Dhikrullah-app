import { Compass, Gauge, Highlighter, Volume2, type LucideIcon } from 'lucide-react-native';

// "What's New" changelog shown once after an update. Bump WHATS_NEW_VERSION on
// each release that should surface a pop-up; update WHATS_NEW_ITEMS to match.
// New installs are stamped with the current version at the end of onboarding, so
// they never see the pop-up for the version they installed.

export const WHATS_NEW_VERSION = '2';
export const META_KEY_WHATS_NEW_SEEN = 'whats_new_seen';

// "New" bubble on the Qibla tab.
export const META_KEY_QIBLA_BADGE_SEEN = 'qibla_badge_seen';

export interface WhatsNewItem {
  Icon: LucideIcon;
  title: string;
  body: string;
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    Icon: Volume2,
    title: 'New recitation audio',
    body: 'Beautiful new recordings by Abdul Rauf across the dhikr collection.',
  },
  {
    Icon: Highlighter,
    title: 'Read along',
    body: 'Each word lights up and the text scrolls with the audio as it plays.',
  },
  {
    Icon: Gauge,
    title: 'Playback speed',
    body: 'Slow the recitation down or speed it up, from 0.5× to 3×, in Settings › Audio.',
  },
  {
    Icon: Compass,
    title: 'New Qibla finder',
    body: 'A redesigned compass with your location at a glance and a more accurate direction.',
  },
];
