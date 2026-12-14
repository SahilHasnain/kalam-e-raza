import { Pressable, StyleSheet, Text, View } from "react-native";
import type { TextInput as TextInputType } from "react-native";
import { borderRadius, colors, spacing } from "@/src/constants/theme";
import { FONT_NASTALIQ } from "@/src/constants/fonts";
import type { SearchSelection } from "@/src/components/SearchBar";

const ROWS = [
  ["ا", "ب", "پ", "ت", "ٹ", "ث", "ج", "چ"],
  ["ح", "خ", "د", "ڈ", "ذ", "ر", "ڑ", "ز"],
  ["ژ", "س", "ش", "ص", "ض", "ط", "ظ", "ع"],
  ["غ", "ف", "ق", "ک", "گ", "ل", "م", "ن"],
  ["ں", "و", "ہ", "ھ", "ء", "ی", "ے", "ئ"],
];

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  selectionRef: { current: SearchSelection };
  inputRef: { current: TextInputType | null };
  onClose: () => void;
};

export function UrduKeyboard({ value, onChangeText, selectionRef, inputRef, onClose }: Props) {
  const placeCursor = (start: number, end = start) => {
    const selection = { start, end };
    selectionRef.current = selection;
    requestAnimationFrame(() => inputRef.current?.setNativeProps({ selection }));
  };

  const insert = (text: string) => {
    const start = Math.min(selectionRef.current.start, value.length);
    const end = Math.min(selectionRef.current.end, value.length);
    const next = value.slice(0, start) + text + value.slice(end);
    const cursor = start + text.length;
    onChangeText(next);
    placeCursor(cursor);
  };

  const backspace = () => {
    let start = Math.min(selectionRef.current.start, value.length);
    const end = Math.min(selectionRef.current.end, value.length);
    if (start === end && start > 0) {
      start -= 1;
      const code = value.charCodeAt(start);
      if (code >= 0xdc00 && code <= 0xdfff && start > 0) start -= 1;
    }
    if (start === end) return;
    onChangeText(value.slice(0, start) + value.slice(end));
    placeCursor(start);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            onChangeText("");
            placeCursor(0);
          }}
          hitSlop={8}
        >
          <Text style={styles.headerAction}>Clear</Text>
        </Pressable>
        <Text style={styles.headerTitle}>اردو کی بورڈ</Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <Text style={styles.headerAction}>Done</Text>
        </Pressable>
      </View>
      {ROWS.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((key) => (
            <Pressable
              key={`${rowIndex}-${key}`}
              onPress={() => insert(key)}
              style={styles.key}
              accessibilityRole="button"
              accessibilityLabel={`Urdu ${key}`}
            >
              <Text style={styles.keyText}>{key}</Text>
            </Pressable>
          ))}
        </View>
      ))}
      <View style={styles.actionRow}>
        <Pressable onPress={() => insert("،")} style={[styles.actionKey, styles.symbolKey]}>
          <Text style={styles.actionText}>،</Text>
        </Pressable>
        <Pressable onPress={() => insert(" ")} style={styles.spaceKey}>
          <Text style={styles.actionText}>Space</Text>
        </Pressable>
        <Pressable onLongPress={backspace} onPress={backspace} style={[styles.actionKey, styles.backspaceKey]}>
          <Text style={styles.actionText}>⌫</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: 1,
    borderTopColor: colors.gray200,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  header: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  headerTitle: {
    color: colors.primaryDark,
    fontFamily: FONT_NASTALIQ,
    fontSize: 15,
    lineHeight: 34,
    includeFontPadding: true,
  },
  headerAction: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  row: {
    flexDirection: "row",
    gap: 4,
    marginBottom: 4,
  },
  key: {
    flex: 1,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.gray200,
  },
  keyText: {
    color: colors.primaryDark,
    fontFamily: FONT_NASTALIQ,
    fontSize: 19,
    lineHeight: 40,
    includeFontPadding: true,
    textAlignVertical: "center",
  },
  actionRow: {
    flexDirection: "row",
    gap: 6,
  },
  actionKey: {
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: borderRadius.sm,
  },
  symbolKey: {
    width: 54,
    backgroundColor: colors.white,
  },
  backspaceKey: {
    width: 54,
    backgroundColor: colors.primaryLight,
  },
  spaceKey: {
    flex: 1,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
    borderRadius: borderRadius.sm,
  },
  actionText: {
    color: colors.primaryDark,
    fontFamily: FONT_NASTALIQ,
    fontSize: 16,
    fontWeight: "700",
  },
});