import {
  type Asset,
  type AssetCategory,
  type AssetGroup,
  daysBetween,
  debtGroups as owedGroups,
  isOverdrawn,
  movedSinceEntry,
  type NetWorth,
  ownGroups,
  type SupportedCurrency,
} from "pulpe-shared";

import { formatCurrency } from "@/core/ui/amount-format";
import { formatDayMonth } from "@/core/ui/date-format";

/** One card of the page: a Type and its assets, or the overdrawn accounts. */
export interface NetWorthGroup {
  id: string;
  name: string;
  total: number;
  assets: Asset[];
  /** False for « Découverts », which gathers accounts of several Types. */
  isType: boolean;
}

export interface NetWorthSections {
  baseCurrency: SupportedCurrency;
  net: number;
  gross: number;
  debtsTotal: number;
  incomplete: boolean;
  /** What I have, by Type, with the total the API returns. */
  categories: NetWorthGroup[];
  /** What I owe, by Type, then the overdrawn accounts. */
  debtGroups: NetWorthGroup[];
  archived: Asset[];
  /** Active assets the API could not convert: the totals leave them out. */
  unconverted: Asset[];
  hasForeignValues: boolean;
  isEmpty: boolean;
}

export const OVERDRAFTS_GROUP_ID = "overdrafts";

const isActive = (asset: Asset) => asset.archivedAt === null;

function typeGroup(
  { id, name }: AssetCategory,
  { total, assets }: AssetGroup,
): NetWorthGroup {
  return { id, name, total, assets, isType: true };
}

/** Mirrors `NetWorthSections` on iOS: grouping and order only, no conversion. */
export function buildNetWorthSections(
  netWorth: NetWorth,
  overdraftsName: string,
): NetWorthSections {
  const active = netWorth.assets.filter(isActive);
  const { baseCurrency, net, gross, debts, incomplete } = netWorth.totals;

  const categories = ownGroups(netWorth.categories, active).map((group) =>
    typeGroup(group.category, group),
  );
  const debtGroups = owedGroups(netWorth.categories, active).map((group) =>
    group.category === null
      ? {
          id: OVERDRAFTS_GROUP_ID,
          name: overdraftsName,
          total: group.total,
          assets: group.assets,
          isType: false,
        }
      : typeGroup(group.category, group),
  );

  const archived = netWorth.assets.filter((asset) => !isActive(asset));
  const counted = [
    ...categories.flatMap((group) => group.assets),
    ...active.filter(
      (asset) => asset.direction === "owe" || asset.latestValue < 0,
    ),
  ];

  return {
    baseCurrency,
    net,
    gross,
    debtsTotal: debts,
    incomplete,
    categories,
    debtGroups,
    archived,
    unconverted: counted.filter((asset) => asset.convertedValue === null),
    hasForeignValues: counted.some((asset) => asset.currency !== baseCurrency),
    isEmpty:
      categories.length === 0 &&
      debtGroups.length === 0 &&
      archived.length === 0,
  };
}

export type NetWorthBadge = "overdraft" | "excluded" | "separated";

/** What a row warns about. A followed account is not one: its caption says it. */
export function assetBadges(asset: Asset): NetWorthBadge[] {
  const badges: NetWorthBadge[] = [];
  if (isOverdrawn(asset)) badges.push("overdraft");
  if (isActive(asset) && asset.convertedValue === null) badges.push("excluded");
  if (asset.separatedFromBudget) badges.push("separated");
  return badges;
}

/** Foreign values show their base-currency counterpart; with no rate there is none. */
export function showsConversion(
  asset: Asset,
  baseCurrency: SupportedCurrency,
): boolean {
  return asset.currency !== baseCurrency && asset.convertedValue !== null;
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * « aujourd'hui », « hier », else a count of days, months or years — worded by
 * the catalogs rather than `Intl.RelativeTimeFormat`, which Hermes may lack.
 */
export function assetAgeLabel(
  recordedAt: string,
  now: Date,
  t: Translate,
): string {
  const days = daysBetween(new Date(recordedAt), now);
  if (days <= 0) return t("netWorth.today");
  if (days === 1) return t("netWorth.ageYesterday");
  if (days >= 365) {
    return t("netWorth.ageYears", { count: Math.floor(days / 365) });
  }
  if (days >= 30) {
    return t("netWorth.ageMonths", { count: Math.floor(days / 30) });
  }
  return t("netWorth.ageDays", { count: days });
}

/** « 24 novembre » this year, « 24 novembre 2025 » before, kept on one line. */
export function formatEntryDate(
  recordedAt: string,
  locale: string,
  now: Date = new Date(),
): string {
  const date = new Date(recordedAt);
  const day = formatDayMonth(date, locale);
  const label =
    date.getFullYear() === now.getFullYear()
      ? day
      : `${day} ${date.getFullYear()}`;
  return label.replaceAll(" ", "\u00a0");
}

/** U+2212 for a negative amount, « + » on demand for a positive one. */
export function signedAmount(
  value: number,
  currency: SupportedCurrency,
  showsPlus: boolean,
): string {
  const amount = formatCurrency(Math.abs(value), currency);
  if (value < 0) return `\u2212${amount}`;
  return showsPlus && value > 0 ? `+${amount}` : amount;
}

export function entryCaption(
  asset: Asset,
  locale: string,
  t: Translate,
  categoryName?: string,
  now: Date = new Date(),
): string {
  const moved = movedSinceEntry(asset);
  if (moved === null) {
    const when = assetAgeLabel(asset.latestRecordedAt, now, t);
    return categoryName === undefined
      ? t("netWorth.updated", { when })
      : t("netWorth.updatedIn", { category: categoryName, when });
  }
  const since = {
    amount: signedAmount(moved, asset.currency, true),
    date: formatEntryDate(asset.latestRecordedAt, locale, now),
  };
  return categoryName === undefined
    ? t("netWorth.sinceEntry", since)
    : t("netWorth.sinceEntryDebt", { ...since, category: categoryName });
}

export interface AllocationShare {
  id: string;
  name: string;
  total: number;
  /** Fraction of gross, 0..1. */
  share: number;
}

/** What I have by Type, largest first, as a share of the gross the API returns. */
export function allocationShares(
  categories: NetWorthGroup[],
  gross: number,
): AllocationShare[] {
  if (gross <= 0) return [];
  return categories
    .filter((category) => category.total > 0)
    .map(({ id, name, total }) => ({ id, name, total, share: total / gross }))
    .sort((a, b) => b.total - a.total);
}
