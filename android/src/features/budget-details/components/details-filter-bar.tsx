import { FadingRail } from "@/core/ui/fading-rail";
import { FilterChip } from "@/core/ui/filter-chip";
import { useTranslation } from "@/core/i18n/locale-store";

import type {
  CheckedCounts,
  CheckedFilter,
  DetailsFilters,
} from "../budget-details-selectors";

/** The rail of the boards: what is left to point comes first, « Pointé » is gone (« Tout » shows it). */
const CHIPS: { key: CheckedFilter; count?: keyof CheckedCounts }[] = [
  { key: "unchecked", count: "unchecked" },
  { key: "all" },
  { key: "over", count: "over" },
];

function shownCount(
  chip: (typeof CHIPS)[number],
  counts: CheckedCounts,
): number | undefined {
  if (chip.count === undefined) return undefined;
  const count = counts[chip.count];
  return chip.key === "over" && count === 0 ? undefined : count;
}

interface DetailsFilterBarProps {
  filters: DetailsFilters;
  checkedCounts: CheckedCounts;
  onChange: (filters: DetailsFilters) => void;
}

/**
 * The one question the rail asks: « what is left to do? ». Each count is
 * computed against the nature already chosen in the month's menu, so a chip
 * reading zero is telling the truth about what tapping it would show. « Dépassées »
 * shows no count at zero, and its count is ochre when there is one.
 *
 * Searching is not one of these rows: it takes over the app bar, which is where
 * Android puts it.
 */
export function DetailsFilterBar({
  filters,
  checkedCounts,
  onChange,
}: DetailsFilterBarProps) {
  const { t } = useTranslation();

  return (
    <FadingRail>
      {CHIPS.map((chip) => (
        <FilterChip
          key={chip.key}
          selected={filters.checked === chip.key}
          onPress={() => onChange({ ...filters, checked: chip.key })}
          count={shownCount(chip, checkedCounts)}
          isCountOver={chip.key === "over"}
        >
          {t(`budgets.detail.filters.${chip.key}`)}
        </FilterChip>
      ))}
    </FadingRail>
  );
}
