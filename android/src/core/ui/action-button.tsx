import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";
import { Button, useTheme } from "react-native-paper";

import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { ACTION_HEIGHT, EMPHASIS, RADIUS } from "@/core/ui/theme";

type PaperButtonProps = ComponentProps<typeof Button>;

interface ActionButtonProps extends Omit<
  PaperButtonProps,
  "mode" | "buttonColor"
> {
  /**
   * `primary` is the one green pill a screen has. `secondary` is the pale green
   * pill beside or under it. `text` is a green label with no fill. `destructive`
   * is reserved for what cannot be undone — pale red with red text, the only
   * place true red is allowed.
   */
  variant?: "primary" | "secondary" | "text" | "destructive";
  /** `small` is the boards' 15-point pill, still held to the 48dp target. */
  size?: "regular" | "small";
}

/**
 * Paper's own M3 button, named by intent and drawn as the boards draw it: a
 * 52dp pill, its label 17 semibold in the system face. The 48dp target and the
 * ripple stay Paper's.
 */
export function ActionButton({
  variant = "primary",
  size = "regular",
  style,
  contentStyle,
  labelStyle,
  ...rest
}: ActionButtonProps) {
  const theme = useTheme();
  const financial = useFinancialColors();
  const wash = useV2Colors();

  // The boards fade a pill that cannot be pressed yet instead of greying it:
  // the same green at 45%, its label still white.
  const fades =
    rest.disabled === true &&
    (variant === "primary" || variant === "secondary");

  const look = {
    primary: {
      buttonColor: theme.colors.primary,
      textColor: theme.colors.onPrimary,
    },
    secondary: { buttonColor: wash.accentWash, textColor: wash.accentInk },
    text: { buttonColor: undefined, textColor: theme.colors.primary },
    destructive: {
      buttonColor: financial.destructiveContainer,
      textColor: financial.destructive,
    },
  }[variant];

  return (
    <Button
      {...rest}
      mode={variant === "text" ? "text" : "contained"}
      buttonColor={look.buttonColor}
      textColor={rest.textColor ?? look.textColor}
      style={[
        styles.pill,
        fades && { backgroundColor: look.buttonColor, opacity: EMPHASIS.faded },
        style,
      ]}
      contentStyle={[
        {
          minHeight:
            variant === "text" ? ACTION_HEIGHT.text : ACTION_HEIGHT.pill,
        },
        contentStyle,
      ]}
      labelStyle={[
        styles.label,
        size === "small" && styles.smallLabel,
        fades && { color: rest.textColor ?? look.textColor },
        labelStyle,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: RADIUS.full },
  label: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  smallLabel: { fontSize: 15, lineHeight: 20 },
});
