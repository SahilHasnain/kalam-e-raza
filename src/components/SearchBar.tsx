import { Pressable, Text, TextInput, View } from "react-native";
import type { TextInput as TextInputType } from "react-native";
import type { Lang } from "@/src/types";
import { FONT_NASTALIQ } from "@/src/constants/fonts";
import { colors, borderRadius, spacing } from "@/src/constants/theme";

export type SearchSelection = { start: number; end: number };
type SearchSelectionRef = { current: SearchSelection };
type SearchInputRef = { current: TextInputType | null };

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  variant?: "header" | "surface";
  lang?: Lang;
  romanInput?: boolean;
  selectionRef?: SearchSelectionRef;
  inputRef?: SearchInputRef;
  onFocus?: () => void;
};

export function SearchBar({
  value,
  onChangeText,
  placeholder = "Search kalams...",
  variant = "surface",
  lang = "ro",
  romanInput = false,
  selectionRef,
  inputRef,
  onFocus,
}: Props) {
  const isHeader = variant === "header";
  const isUrduInput = lang === "ur" && !romanInput;
  const systemKeyboardEnabled = lang !== "ur" || romanInput;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: isHeader ? colors.primaryLight : colors.surface,
        borderRadius: borderRadius.md,
        borderWidth: isHeader ? 0 : 1,
        borderColor: colors.gray200,
        paddingHorizontal: isHeader ? spacing.md : spacing.lg,
        paddingVertical: isHeader ? 0 : spacing.sm,
      }}
    >
      <Text style={{ fontSize: 14, marginRight: spacing.sm }}>🔍</Text>
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onSelectionChange={(event) => {
          if (isUrduInput && selectionRef) {
            selectionRef.current = event.nativeEvent.selection;
          }
        }}
        placeholder={placeholder}
        placeholderTextColor={isHeader ? colors.mist : colors.gray400}
        style={{
          flex: 1,
          minHeight: isHeader ? 40 : undefined,
          fontSize: isHeader ? 14 : 16,
          color: isHeader ? colors.white : colors.ivory,
          paddingVertical: isHeader ? 0 : spacing.xs,
          fontFamily: isUrduInput ? FONT_NASTALIQ : undefined,
          textAlign: isUrduInput ? "right" : "left",
          writingDirection: isUrduInput ? "rtl" : "ltr",
        }}
        autoCapitalize="none"
        autoCorrect={false}
        inputMode={systemKeyboardEnabled ? undefined : "none"}
        showSoftInputOnFocus={systemKeyboardEnabled}
      />
      {value.length > 0 && (
        <Pressable
          onPress={() => {
            onChangeText("");
            if (selectionRef) selectionRef.current = { start: 0, end: 0 };
            inputRef?.current?.setNativeProps({ selection: { start: 0, end: 0 } });
          }}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={{ fontSize: 14, color: isHeader ? colors.goldLight : colors.mist }}>✕</Text>
        </Pressable>
      )}
    </View>
  );
}
