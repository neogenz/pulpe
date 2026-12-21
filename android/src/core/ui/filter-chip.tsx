import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import { Chip, useTheme } from "react-native-paper";

import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { RADIUS } from "@/core/ui/theme";

type ChipProps = ComponentProps<typeof Chip>;

interface FilterChipProps extends Omit<ChipProps, "mode" | "children"> {
  children: ReactNode;
  /** A figure after the label, quieter than it: `À pointer 7`. Never shown at zero by the caller. */
  count?: number;
  /** Writes the count in ochre: what it counts went past its plan. */
  isCountOver?: boolean;
  /** Marks the selected chip with a check, as a single-choice filter does on the boards. */
  hasCheck?: boolean;
}

/**
 * One choice in a row of them: the state of the month's list, the kind of
 * choice in a form. `PulpeChip` on iOS, `.chip` on the boards.
 *
 * Idle, a white pill ringed by a hairline; selected, the pale green wash ringed
 * in the action green. The ring and the wash are the two signals, so the
 * selection survives a colour-blind eye and a dark theme alike; a check mark
 * is added only where a board draws one (`hasCheck`).
 */
export function FilterChip({
  selected,
  style,
  children,
  count,
  isCountOver = false,
  hasCheck = false,
  ...rest
}: FilterChipProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const isSelected = selected === true;
  const ink = isSelected ? v2.accentInk : theme.colors.onSurface;

  return (
    <Chip
      {...rest}
      selected={selected}
      showSelectedCheck={hasCheck}
      mode="outlined"
      selectedColor={ink}
      textStyle={styles.label}
      style={[
        styles.chip,
        {
          backgroundColor: isSelected ? v2.accentWash : theme.colors.surface,
          borderColor: isSelected ? theme.colors.primary : v2.line2,
          borderWidth: isSelected ? SELECTED_RING : 1,
        },
        style,
      ]}
      // Paper sets no minimum height on an MD3 chip, and the board's pill is 36:
      // twelve short of Material's floor, on the row this app asks the most
      // taps of. Paper applies the slop to the ripple inside the pill, which is
      // 32 high, so the chip keeps its drawn size and answers across 48.
      hitSlop={CHIP_SLOP}
    >
      <Text style={{ color: ink }}>
        {children}
        {count !== undefined && (
          <Text
            style={[
              styles.count,
              {
                color: isCountOver
                  ? financial.overBudget
                  : theme.colors.onSurfaceVariant,
              },
            ]}
          >
            {` ${count}`}
          </Text>
        )}
      </Text>
    </Chip>
  );
}

/** Half of what `TOUCH_TARGET` is missing on the 32 dp ripple, taken on each side. */
const CHIP_SLOP = 8;
const SELECTED_RING = 1.5;

const styles = StyleSheet.create({
  chip: { minHeight: 36, borderRadius: RADIUS.full, justifyContent: "center" },
  label: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  count: { fontSize: 13, fontWeight: "700" },
});
