import { Text, type TextProps } from "react-native";
import { FONT_ARABIC, FONT_DEVANAGARI, FONT_NASTALIQ } from "@/src/constants/fonts";

type Props = TextProps & {
  children: React.ReactNode;
  isRtl?: boolean;
  compact?: boolean;
  arabic?: boolean;
};

export function NastaliqText({ style, children, isRtl, compact, arabic, ...props }: Props) {
  const content = typeof children === "string" ? children : "";
  const isUrdu = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(content);
  const isHindi = /[\u0900-\u097F]/.test(content);
  const rtl = isRtl || isUrdu;

  return (
    <Text
      style={[
        style,
        rtl && { writingDirection: "rtl" },
        arabic && { fontFamily: FONT_ARABIC },
        !arabic && isUrdu && {
          fontFamily: FONT_NASTALIQ,
          lineHeight: compact ? 24 : 40,
          paddingTop: compact ? 0 : 4,
          includeFontPadding: true,
        },
        isHindi && { fontFamily: FONT_DEVANAGARI },
      ]}
      {...props}
    >
      {children}
    </Text>
  );
}
