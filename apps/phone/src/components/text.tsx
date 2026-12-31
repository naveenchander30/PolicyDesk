import { Text as NativeText, StyleSheet, type TextProps } from "react-native";
import { FONTS, useColors, type Colors } from "@/theme";

type Props = TextProps & {
  variant?: keyof typeof styles;
  color?: keyof Colors;
};

/** All words in the app. The light weight is for labels, dates and quiet facts, never for buttons or long text. */
export function Text({ variant = "body", color = "text", style, ...props }: Props) {
  const colors = useColors();
  return <NativeText style={[styles[variant], { color: colors[color] }, style]} {...props} />;
}

const font = (fontFamily: string, fontSize: number, lineHeight: number, tracking = 0) => ({
  fontFamily,
  fontSize,
  lineHeight,
  letterSpacing: fontSize * tracking,
  includeFontPadding: false,
});

const styles = StyleSheet.create({
  /** The name of a screen or a record. */
  title: font(FONTS.heavy, 38, 42, -0.04),
  heading: font(FONTS.heavy, 26, 31, -0.035),
  subheading: font(FONTS.heavy, 20, 25, -0.03),
  name: font(FONTS.bold, 18, 23, -0.02),
  amount: font(FONTS.heavy, 20, 25, -0.03),
  body: font(FONTS.medium, 16, 23),
  strong: font(FONTS.bold, 16, 23),
  small: font(FONTS.medium, 14, 19),
  quiet: font(FONTS.quiet, 15, 21),
});
