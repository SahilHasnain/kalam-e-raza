import { Pressable, Text, TextInput, View } from "react-native";
import { colors, borderRadius, spacing } from "@/src/constants/theme";

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  variant?: "header" | "surface";
};

export function SearchBar({
  value,
  onChangeText,
  placeholder = "Search kalams...",
  variant = "surface",
}: Props) {
  const isHeader = variant === "header";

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
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={isHeader ? colors.mist : colors.gray400}
        style={{
          flex: 1,
          minHeight: isHeader ? 40 : undefined,
          fontSize: isHeader ? 14 : 16,
          color: isHeader ? colors.white : colors.ivory,
          paddingVertical: isHeader ? 0 : spacing.xs,
        }}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {value.length > 0 && (
        <Pressable onPress={() => onChangeText("")} hitSlop={8} accessibilityRole="button">
          <Text style={{ fontSize: 14, color: isHeader ? colors.goldLight : colors.mist }}>✕</Text>
        </Pressable>
      )}
    </View>
  );
}
