import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Sparkles, X } from 'lucide-react-native';
import { useTheme } from '@/context/ThemeContext';
import { useBackdropDim } from '@/lib/useBackdropDim';
import { WHATS_NEW_ITEMS } from '@/constants/whatsNew';

interface Props {
  visible: boolean;
  onClose: () => void;
}

// One-time "What's New" pop-up shown after an app update. Lists the notable
// changes for the current release (see constants/whatsNew.ts).
export function WhatsNewModal({ visible, onClose }: Props) {
  const { palette } = useTheme();
  const backdrop = useBackdropDim(0.45);
  const cardBg = palette.scheme === 'dark' ? palette.bgMid : '#FFFFFF';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: backdrop }]} onPress={onClose}>
        <Pressable style={[styles.card, { backgroundColor: cardBg }]} onPress={() => {}}>
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.cardBorder, { borderColor: palette.glassBorder }]}
          />

          <View style={styles.header}>
            <View style={[styles.iconTile, { backgroundColor: palette.accentLight }]}>
              <Sparkles size={18} color={palette.accent} strokeWidth={2} />
            </View>
            <Text style={[styles.eyebrow, { color: palette.accent }]}>WHAT&apos;S NEW</Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.6 }]}
            >
              <X size={18} color={palette.textMid} strokeWidth={2} />
            </Pressable>
          </View>

          <View style={[styles.divider, { backgroundColor: palette.glassBorder }]} />

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {WHATS_NEW_ITEMS.map((item, i) => (
              <View key={i} style={styles.item}>
                <View style={[styles.itemIcon, { backgroundColor: palette.accentLight }]}>
                  <item.Icon size={18} color={palette.accent} strokeWidth={2} />
                </View>
                <View style={styles.itemText}>
                  <Text style={[styles.itemTitle, { color: palette.textDark }]}>{item.title}</Text>
                  <Text style={[styles.itemBody, { color: palette.textMid }]}>{item.body}</Text>
                </View>
              </View>
            ))}
          </ScrollView>

          <Pressable
            onPress={onClose}
            style={({ pressed }) => [
              styles.cta,
              { backgroundColor: palette.accent },
              pressed && { opacity: 0.78 },
            ]}
          >
            <Text style={styles.ctaText}>Got it</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
    overflow: 'hidden',
  },
  cardBorder: {
    borderWidth: 1,
    borderRadius: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 12,
  },
  iconTile: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginBottom: 14,
    opacity: 0.6,
  },
  list: {
    maxHeight: 340,
  },
  item: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
    alignItems: 'flex-start',
  },
  itemIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: {
    flex: 1,
    paddingTop: 1,
  },
  itemTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    marginBottom: 3,
  },
  itemBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  cta: {
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 2,
  },
  ctaText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
