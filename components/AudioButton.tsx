import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus, type AudioSource } from 'expo-audio';
import { Pause, Volume2, VolumeX } from 'lucide-react-native';
import { useTheme } from '@/context/ThemeContext';
import { usePrefs } from '@/context/PrefsContext';
import { audioSync } from '@/lib/audioSync';

interface Props {
  source?: AudioSource;
  dhikrId: string;
}

export function AudioButton({ source, dhikrId }: Props) {
  const { palette } = useTheme();
  const { audioSpeed } = usePrefs();
  const player = useAudioPlayer(source ?? null);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    if (status.didJustFinish) {
      try {
        // Pause *before* rewinding — on Android the player is still in a
        // "playing" state at finish, so seekTo(0) alone restarts it (loops).
        player.pause();
        player.seekTo(0);
      } catch (e) {
        if (__DEV__) console.warn('[AudioButton] seekTo failed', e);
      }
    }
  }, [status.didJustFinish, player]);

  useEffect(() => {
    try {
      player.loop = false; // never auto-repeat — play once per press
      player.pause();
      player.seekTo(0);
    } catch {
      // pre-load may not be ready yet; safe to ignore
    }
  }, [dhikrId, player]);

  const playing = status.playing;
  const disabled = !source;

  // Apply the user's playback-speed preference (pitch-corrected). currentTime
  // stays in media time, so the highlight timings remain valid at any speed.
  useEffect(() => {
    try {
      player.shouldCorrectPitch = true;
      player.setPlaybackRate(audioSpeed, 'high');
    } catch {
      // player may not be ready yet; re-applied when it/the speed changes
    }
  }, [audioSpeed, player]);

  // Publish playback position for live word highlighting + auto-scroll.
  useEffect(() => {
    if (!playing) {
      if (audioSync.get().dhikrId === dhikrId) audioSync.update({ playing: false });
      return;
    }
    audioSync.update({ dhikrId, playing: true, positionMs: player.currentTime * 1000 });
    const id = setInterval(() => {
      audioSync.update({ dhikrId, playing: true, positionMs: player.currentTime * 1000 });
    }, 60);
    return () => clearInterval(id);
  }, [playing, dhikrId, player]);

  // Clear the shared state when this button unmounts (e.g. leaving the page).
  useEffect(() => {
    return () => {
      if (audioSync.get().dhikrId === dhikrId) audioSync.stop();
    };
  }, [dhikrId]);

  const toggle = () => {
    if (!source) return;
    try {
      if (playing) {
        player.pause();
        return;
      }
      if (status.duration > 0 && status.currentTime >= status.duration) {
        player.seekTo(0);
      }
      player.play();
    } catch (e) {
      if (__DEV__) console.warn('[AudioButton] playback error', e);
    }
  };

  const Icon = disabled ? VolumeX : playing ? Pause : Volume2;
  const color = disabled ? palette.textDim : palette.accent;

  return (
    <Pressable
      onPress={toggle}
      disabled={disabled}
      hitSlop={10}
      style={[
        styles.btn,
        { backgroundColor: palette.glassBg },
        disabled && styles.disabled,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.borderOverlay,
          { borderColor: palette.glassBorder },
        ]}
      />
      <Icon size={18} color={color} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  borderOverlay: {
    borderWidth: 1,
    borderRadius: 17,
  },
  disabled: {
    opacity: 0.5,
  },
});
