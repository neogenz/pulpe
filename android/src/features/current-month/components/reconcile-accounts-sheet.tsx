import {
  accountsHeldOn,
  ANALYTICS_EVENTS,
  type BudgetLine,
  type ComparisonScreen,
  partlySpentBudgetLines,
  type SeparatedAccountMovements,
  type SupportedCurrency,
  type Transaction,
  type TransactionCreate,
} from "pulpe-shared";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { Button, IconButton } from "react-native-paper";
import { randomUUID } from "react-native-quick-crypto";

import { hasClientKey } from "@/core/crypto/client-key-manager";
import { useTranslation } from "@/core/i18n/locale-store";
import { captureEvent } from "@/core/observability/analytics";
import { hapticFailure, hapticSuccess } from "@/core/ui/haptics";
import { Notice } from "@/core/ui/notice";
import { FormModal } from "@/core/ui/sheet";
import { SPACING, TOUCH_TARGET } from "@/core/ui/theme";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { useVaultStore } from "@/core/vault/vault-store";
import {
  useChecksSettled,
  useToggleCheck,
} from "@/features/budgets/toggle-check-mutation";
import { useFollowAccounts } from "@/features/net-worth/net-worth-queries";
import { loadFirstMovementState } from "@/features/transactions/first-movement-tracker";
import { useCreateTransaction } from "@/features/transactions/transaction-mutations";

import type { RealizedMetrics } from "../current-month-view-model";
import {
  addableGroups,
  type AccountRow,
  assetRow,
  comparedBalances,
  freeAccountsToRemember,
  freeRow,
  isEmptyPlan,
  nextRowId,
  planAccountLinks,
  restoreRows,
  seedRows,
  summarizeRows,
} from "../reconcile-account-links";
import { keepReconcileDraft, reconcileDraft } from "../reconcile-draft";
import { readFreeAccounts, saveFreeAccounts } from "../reconcile-free-accounts";
import {
  useEarlierSeparatedMovements,
  useReconcileLinkedAccounts,
  useReconcileSeparatedAccounts,
} from "../reconcile-linked-accounts";
import {
  buildAdjustmentPayload,
  buildComparison,
  type SuggestionRow,
} from "../reconciliation";
import {
  markReconcileGuideSeen,
  useHasSeenReconcileGuide,
} from "../reconcile-guide-gate";
import {
  hasSeenReconcileValuesNotice,
  markReconcileValuesNoticeSeen,
  valuesNoticeOutcome,
} from "../reconcile-values-notice-gate";
import {
  type AddAccountChoice,
  ReconcileAddAccountSheet,
} from "./reconcile-add-account-sheet";
import { ReconcileAccountsStep } from "./reconcile-accounts-step";
import { ReconcileSeparatedSheet } from "./reconcile-separated-sheet";
import {
  ReconcileCompareActions,
  ReconcileCompareStep,
} from "./reconcile-compare-step";
import { useReconcileGuidePage } from "./reconcile-guide-page";
import {
  type ValuesNotice,
  useReconcileValuesNoticePage,
} from "./reconcile-values-notice";
import {
  type ReasonChoice,
  type ReasonsSnapshot,
  ReconcileReasonsSheet,
} from "./reconcile-reasons-sheet";

type Step = 1 | 2;

const FIRST_ROW = freeRow(0, "own");

const assetIdOf = (account: AccountRow["account"]) =>
  account.kind === "asset" ? [account.id] : [];

/** What the loaded month has pointed, and what it leaves to spend. */
export interface ReconcileMonth {
  realized: RealizedMetrics;
  /** « Disponible à dépenser ». */
  available: number;
  /** Its live rows: pointing one from here moves the gap. */
  budgetLines: BudgetLine[];
  transactions: Transaction[];
  /** The month's movements of each separated account: the chosen ones are offered for pointing. */
  separatedAccounts: SeparatedAccountMovements[];
  /** The month compared. */
  period: { month: number; year: number };
}

interface ReconcileAccountsSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  /** The adjustment is written and the flow is over; the screen says so. */
  onRecorded: () => void;
  /**
   * A write refused after the screen left its month: the sheet closes, and
   * its own notice with it, so the screen says so instead.
   */
  onRecordFailed: () => void;
  onViewItemsToCheck: () => void;
  /** The month this opening was made on: the only one it ever writes to. */
  budgetId: string;
  /** `null` once the screen no longer holds that month, or holds none. */
  month: ReconcileMonth | null;
  currency: SupportedCurrency;
}

/**
 * The bank's balances against what Pulpe holds as checked, in two steps: what
 * the accounts hold, then the comparison and what explains the gap. The gap
 * becomes one checked entry at most — never a saving, never more than one per
 * comparison.
 *
 * Nothing typed here outlives the sheet: every way out resets it, so the next
 * opening starts from one empty amount. The vault locking under it is not a
 * way out: what was typed is kept for the Accueil to reopen (`reconcile-draft`).
 */
export function ReconcileAccountsSheet({
  isVisible,
  onDismiss,
  onRecorded,
  onRecordFailed,
  onViewItemsToCheck,
  budgetId,
  month,
  currency,
}: ReconcileAccountsSheetProps) {
  const { t } = useTranslation();
  const create = useCreateTransaction("reconciliation");
  const follow = useFollowAccounts();
  const toggle = useToggleCheck(budgetId);
  const checksSettled = useChecksSettled();
  const settings = useUserSettings().data;
  const payDayOfMonth = settings?.payDayOfMonth ?? null;
  const defaultAccountId = settings?.defaultAccountId ?? null;
  // What the reasons sheet shows, as step 2 was when it opened it, and from which screen.
  const [reasons, setReasons] = useState<
    (ReasonsSnapshot & { screen: ComparisonScreen }) | null
  >(null);
  // One check at a time, from the tap to the month read after it: the gap
  // moves with each one, so nothing is written or ended meanwhile.
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [hasPointFailed, setPointFailed] = useState(false);
  // The last re-read of the chosen accounts' values failed: the gap still counts
  // the old ones, so noting it would count a pointed movement twice.
  const [hasRereadFailed, setRereadFailed] = useState(false);
  // A pointing done while nothing was chosen did not read the separated values, which it may have moved: the next account chosen reads them once.
  const areValuesOutdated = useRef(false);
  // Asked before the adjustment is saved: afterwards the server always says yes.
  useEffect(() => {
    if (isVisible) void loadFirstMovementState();
  }, [isVisible]);
  const linked = useReconcileLinkedAccounts(isVisible, currency);
  // Read live, unlike the balance lines: their values move with each pointing.
  const {
    accounts: separated,
    reread,
    readFailed,
  } = useReconcileSeparatedAccounts(isVisible, currency);
  // Set by hand in « Choisir » (or « Oui, le retirer »), this comparison's only, per account: an account without one follows the balances typed.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  // The accounts of Mon patrimoine compared as of the last render: when one enters or leaves, what it holds follows it again.
  const [seenHolders, setSeenHolders] = useState<string[]>([]);
  // What the chosen accounts still have to point in the months before; the ones pointed here leave it at once.
  const earlier = useEarlierSeparatedMovements(
    budgetId,
    isVisible && separated.length > 0,
  );
  const [pointedEarlierIds, setPointedEarlierIds] = useState<string[]>([]);
  const earlierMonths = earlier.months.map((earlierMonth) => ({
    ...earlierMonth,
    separatedAccounts: earlierMonth.separatedAccounts.map((section) => ({
      ...section,
      budgetLines: section.budgetLines.filter(
        ({ id }) => !pointedEarlierIds.includes(id),
      ),
      transactions: section.transactions.filter(
        ({ id }) => !pointedEarlierIds.includes(id),
      ),
    })),
  }));
  const [isSeparatedOpen, setSeparatedOpen] = useState(false);
  // The re-read launched by « Choisir » or « Réessayer »: the gap must not be noted on old values meanwhile.
  const [isRereading, setRereading] = useState(false);
  const [rows, setRows] = useState<AccountRow[]>([FIRST_ROW]);
  const holderIds = [
    ...new Set(
      comparedBalances(rows).flatMap(({ account }) => assetIdOf(account)),
    ),
  ].sort();
  if (seenHolders.join() !== holderIds.join()) {
    const changed = [
      ...holderIds.filter((id) => !seenHolders.includes(id)),
      ...seenHolders.filter((id) => !holderIds.includes(id)),
    ];
    const forgotten = heldOn(changed);
    setSeenHolders(holderIds);
    setOverrides((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([id]) => !forgotten.includes(id)),
      ),
    );
  }
  const heldIds = heldOn(holderIds);
  const chosenIds = separated
    .filter(({ id }) => overrides[id] ?? heldIds.includes(id))
    .map(({ id }) => id);
  const chosen = separated.filter(({ id }) => chosenIds.includes(id));
  function setChosen(id: string, isChosen: boolean) {
    setOverrides((current) => ({ ...current, [id]: isChosen }));
  }
  const isRereadStale = (hasRereadFailed || readFailed) && chosen.length > 0;
  // My accounts as this opening found them: its rows are seeded once, and a
  // refetch never reshuffles them. `undefined` until they are read, `null`
  // when « Mon patrimoine » is off: plain lines, nothing written there.
  const [accounts, setAccounts] = useState<typeof linked>(undefined);
  const [step, setStep] = useState<Step>(1);
  const [before, setBefore] = useState<FiguresBeforeChecks | null>(null);
  // « Aucune … ne correspond » was tapped in this comparison.
  const [isDismissed, setDismissed] = useState(false);
  // The guide opens by itself until it has been seen; « ? » replays it, over
  // whatever step the person is on, typed rows untouched.
  const hasSeenGuide = useHasSeenReconcileGuide();
  const [isGuideRequested, setGuideRequested] = useState(false);
  const guide = useReconcileGuidePage({
    currency,
    source: !isVisible
      ? null
      : isGuideRequested
        ? "help"
        : hasSeenGuide
          ? null
          : "auto",
    onFinish: () => {
      markReconcileGuideSeen();
      setGuideRequested(false);
    },
  });
  // The last page, after the end of the first comparison that had a followed account.
  const [valuesNotice, setValuesNotice] = useState<ValuesNotice | null>(null);
  // Ids only go up: a row added after another was removed never inherits its
  // « field left » state.
  const [nextId, setNextId] = useState(0);
  const [isAddOpen, setAddOpen] = useState(false);
  // The row just added: its field takes the keyboard, once. Cleared as soon as
  // it has, or the step coming back from the guide or step 2 would take it again.
  const [focusRowId, setFocusRowId] = useState<number | null>(null);
  // Flagged once the field is left, never mid-keystroke: "12." is on its way
  // to "12.50". It never counts in the total either way.
  const [leftRowIds, setLeftRowIds] = useState<ReadonlySet<number>>(new Set());
  // `isPending` arrives with the next render; a second tap before it must not
  // write a second adjustment.
  const isSubmitting = useRef(false);
  // One id per adjustment, replayed on a retry: a request whose answer was lost
  // may have committed, and `createOnce` reads it back instead of writing twice.
  const attempt = useRef<TransactionCreate | null>(null);
  // The comparison is over; only « Comparer » starts a new one, so a second
  // « Terminer » in the same render finds it over.
  const isCompleted = useRef(false);

  if (isVisible && accounts === undefined && linked !== undefined) {
    setAccounts(linked);
    // A sheet lost to the auto-lock comes back with what was typed.
    const draft = reconcileDraft(budgetId);
    const seeded =
      draft === null
        ? seedRows(linked?.assets ?? null, readFreeAccounts())
        : restoreRows(draft.rows, linked);
    setNextId(nextRowId(seeded));
    setRows(seeded);
    // A restored draft keeps its chosen set as is.
    setSeenHolders(
      [
        ...new Set(
          comparedBalances(seeded).flatMap(({ account }) => assetIdOf(account)),
        ),
      ].sort(),
    );
    setOverrides(
      draft === null
        ? {}
        : Object.fromEntries([
            ...draft.unchosenIds.map((id) => [id, false]),
            ...draft.chosenIds.map((id) => [id, true]),
          ]),
    );
  }

  const summary = summarizeRows(rows);
  const comparison =
    step !== 2 || summary.totalCents === null || month === null
      ? null
      : buildComparison({
          onAccountsCents: summary.totalCents,
          realizedBalance: month.realized.realizedBalance,
          available: month.available,
          budgetLines: month.budgetLines,
          transactions: month.transactions,
          chosen,
          separatedAccounts: month.separatedAccounts,
          offered: separated,
          earlier: { months: earlierMonths, period: month.period },
          currency,
          comparedBefore: before?.compared ?? null,
          realizedBefore: before?.realized ?? null,
          isDismissed,
          payDayOfMonth,
          today: new Date(),
        });
  // Offered even when the card is the only account: removing it then goes back to step 1.
  const oweTotal =
    summary.hasOwe && comparison !== null && comparison.gap < 0
      ? summary.oweCents / 100
      : null;
  const isBusy = create.isPending || checkingId !== null || isRereading;

  // The separated accounts whose money is on these accounts of Mon patrimoine.
  function heldOn(assetIds: string[]): string[] {
    return accountsHeldOn(separated, assetIds).map(({ id }) => id);
  }

  // The accounts I finished with, written to Mon patrimoine. A refusal only
  // says so: the reconciliation stays done.
  function followFinishedAccounts() {
    if (accounts == null) return;
    const plan = planAccountLinks(rows, accounts.assets);
    if (!isEmptyPlan(plan)) follow.mutate(plan);
  }

  // Every way out ends here, so nothing typed outlives the sheet.
  function reset() {
    keepReconcileDraft(null);
    setReasons(null);
    setGuideRequested(false);
    setValuesNotice(null);
    setStep(1);
    setOverrides({});
    setSeenHolders([]);
    setAccounts(undefined);
    setRows([FIRST_ROW]);
    setSeparatedOpen(false);
    setPointedEarlierIds([]);
    earlier.clear();
    setAddOpen(false);
    setFocusRowId(null);
    setLeftRowIds(new Set());
    setPointFailed(false);
    setRereadFailed(false);
    areValuesOutdated.current = false;
    isSubmitting.current = false;
    attempt.current = null;
    create.reset();
  }

  // `isPending` lands a render after `mutate`: until then only the ref knows a
  // write is out, so every exit asks both.
  function dismiss(): boolean {
    if (isBusy || isSubmitting.current) return false;
    guide?.skip();
    reset();
    onDismiss();
    return true;
  }

  // The screen no longer holds the month this opening was made on, or holds
  // none: nothing is left to hold the accounts against, so the sheet closes —
  // once a write already out has settled, on the month it was aimed at. A
  // refusal of that write is handed to the screen, since its notice is here.
  const isOffMonth = isVisible && month === null;
  const closeOffMonth = useEffectEvent(() => {
    // The lock drops the key, then the month: that is not leaving it.
    if (!hasClientKey()) return;
    const hasFailed = create.isError;
    if (dismiss() && hasFailed) onRecordFailed();
  });
  useEffect(() => {
    if (isOffMonth && !isBusy) closeOffMonth();
  }, [isOffMonth, isBusy]);

  // The lock closes every screen, this one with it: keep what was typed.
  const keepUnderLock = useEffectEvent(() => {
    // The comparison is over: only the message is left, nothing to resume.
    if (valuesNotice !== null) return;
    const isLocked = useVaultStore.getState().status === "locked";
    if (!isLocked || !isVisible || accounts === undefined) return;
    // A choice restored before the list was read again is in the overrides only.
    const choices = {
      ...overrides,
      ...Object.fromEntries(
        separated.map(({ id }) => [id, chosenIds.includes(id)]),
      ),
    };
    keepReconcileDraft({
      budgetId,
      rows,
      chosenIds: Object.keys(choices).filter((id) => choices[id]),
      unchosenIds: Object.keys(choices).filter((id) => !choices[id]),
    });
  });
  useEffect(() => () => keepUnderLock(), []);

  function back() {
    if (isBusy || isSubmitting.current) return;
    if (step === 1) {
      dismiss();
      return;
    }
    setStep(1);
  }

  // Each « Comparer » starts a comparison of its own.
  function next() {
    if (summary.totalCents === null || step === 2) return;
    // Names and sides stay for next time; « Retirer » forgets a row here.
    saveFreeAccounts(freeAccountsToRemember(rows));
    setBefore(null);
    setDismissed(false);
    setReasons(null);
    isCompleted.current = false;
    setStep(2);
  }

  function updateRow(
    id: number,
    changes: Partial<Omit<AccountRow, "id" | "account">>,
  ) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    );
  }

  // Seeded and drafted rows took ids of their own: a new one never reuses any.
  function addRow(row: AccountRow) {
    const id = nextId;
    setNextId(id + 1);
    // A second tap in the same render carries the same id: it adds nothing.
    setRows((current) =>
      current.some((existing) => existing.id === id)
        ? current
        : [...current, { ...row, id }],
    );
    setFocusRowId(id);
  }

  function choose(choice: AddAccountChoice) {
    setAddOpen(false);
    addRow(
      choice.kind === "asset"
        ? assetRow(0, choice.asset)
        : freeRow(0, choice.side),
    );
  }

  function removeRow(id: number) {
    setRows((current) => current.filter((row) => row.id !== id));
  }

  // Ends the comparison, counted once; Mon patrimoine gets the balances as the
  // rows stand. `false` when it already was.
  function complete(adjustmentKind: "income" | "expense" | "none"): boolean {
    if (isCompleted.current) return false;
    isCompleted.current = true;
    followFinishedAccounts();
    captureEvent(ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_COMPLETED, {
      adjustment_kind: adjustmentKind,
    });
    return true;
  }

  // The end of the comparison, once it is counted: the first one on this device
  // tells who followed an account that the values no longer move, before the
  // sheet closes. Read from the accounts as they were at opening, before the
  // follow plan wrote.
  function endComparison(after: ValuesNotice["after"]) {
    const outcome = valuesNoticeOutcome({
      hasSeen: hasSeenReconcileValuesNotice(),
      followedBefore:
        accounts == null ? null : accounts.assets.some((a) => a.inPulpe),
    });
    if (outcome !== "none") markReconcileValuesNoticeSeen();
    if (outcome === "show") {
      keepReconcileDraft(null);
      setValuesNotice({
        text: defaultAccountId === null ? "withoutDefault" : "withDefault",
        after,
      });
      return;
    }
    close(after);
  }

  function close(after: ValuesNotice["after"]) {
    reset();
    if (after === "recorded") onRecorded();
    else onDismiss();
  }

  // « Voir les autres raisons ».
  function showReasons() {
    if (comparison === null || month === null || isBusy) return;
    const [partly] = partlySpentBudgetLines(
      month.budgetLines,
      month.transactions,
    );
    const line = month.budgetLines.find(({ id }) => id === partly?.id);
    setReasons({
      screen: comparison.screen,
      gap: comparison.gap,
      hasOwe: summary.hasOwe,
      partlySpent:
        partly && line
          ? { ...partly, name: line.name, amount: line.amount }
          : null,
      note: comparison.note,
    });
  }

  // The sheet only answers; the step does what that answer does here.
  function answerReasons(choice: ReasonChoice) {
    const shown = reasons;
    setReasons(null);
    if (choice === "addOwe") addOwe();
    if (choice === "reviewAccounts") back();
    if (choice === "leave") leave();
    // The figures or the screen moved while it was open (an item to check came
    // in, say): the person sees the new comparison instead.
    if (
      choice === "noteIncome" &&
      comparison?.gap === shown?.gap &&
      comparison?.screen === shown?.screen
    ) {
      record();
    }
  }

  // [Ajouter ce que je dois]: back to the balances with a new « Je dois » row, focused.
  function addOwe() {
    if (isBusy || isSubmitting.current) return;
    setStep(1);
    addRow(freeRow(0, "owe"));
  }

  // The stored item, by id: the server flips it, and it was unchecked when ranked.
  async function check(row: SuggestionRow) {
    if (comparison === null || isBusy || isSubmitting.current) return;
    setPointFailed(false);
    setCheckingId(row.id);
    setBefore((current) => ({
      realized: current?.realized ?? comparison.realized,
      compared: current?.compared ?? comparison.compared,
    }));
    try {
      // A refused check re-reads too: the rows come back as the server holds them.
      await toggle.mutateAsync({
        source: row.source,
        sourceId: row.id,
      });
      if (row.earlier !== null) {
        setPointedEarlierIds((current) => [...current, row.id]);
      }
      hapticSuccess();
    } catch {
      hapticFailure();
      setPointFailed(true);
    } finally {
      // The rows stay put until the month's re-read lands, which may wait behind another check.
      await checksSettled();
      if (row.earlier !== null) await earlier.reread();
      // The chosen accounts' values moved with the pointing: the gap reads them again.
      if (chosen.length > 0) setRereadFailed(!(await reread()));
      else areValuesOutdated.current = true;
      setCheckingId(null);
    }
  }

  async function retryReread() {
    // One read at a time: the first to answer would mark the values fresh while the other still runs.
    if (isRereading) return;
    areValuesOutdated.current = false;
    setRereading(true);
    try {
      setRereadFailed(!(await reread()));
    } finally {
      setRereading(false);
    }
  }

  const rereadOutdatedValues = useEffectEvent(() => void retryReread());
  useEffect(() => {
    if (areValuesOutdated.current && chosen.length > 0 && !isRereading) {
      rereadOutdatedValues();
    }
  }, [chosen.length, isRereading]);

  // « Oui, le retirer »: the value comes off the bank figure, read as it stands now.
  function takeGapMatch(accountId: string) {
    if (isBusy) return;
    setChosen(accountId, true);
    void retryReread();
  }

  function record() {
    if (comparison === null || comparison.gap === 0) return;
    if (isRereadStale) return;
    if (isBusy || isSubmitting.current || isCompleted.current) return;
    isSubmitting.current = true;

    const adjustment = {
      kind: comparison.gap > 0 ? "income" : "expense",
      amount: Math.abs(comparison.gap),
    } as const;
    const previous = attempt.current;
    const payload =
      previous !== null &&
      previous.amount === adjustment.amount &&
      previous.kind === adjustment.kind
        ? previous
        : {
            ...buildAdjustmentPayload({
              budgetId,
              name: t("home.reconcile.compare.entryName"),
              adjustment,
              now: new Date(),
            }),
            id: randomUUID(),
          };
    attempt.current = payload;

    create.mutate(payload, {
      onSuccess: () => {
        complete(adjustment.kind);
        hapticSuccess();
        endComparison("recorded");
      },
      // A refusal keeps the screen: retrying is one press.
      onSettled: () => {
        isSubmitting.current = false;
      },
    });
  }

  // [Terminer], « Laisser comme ça » and « Non, laisser comme ça ».
  function leave() {
    if (comparison === null || isBusy || isSubmitting.current) return;
    if (!complete("none")) return;
    endComparison("dismissed");
  }

  function removeOwe() {
    if (isBusy) return;
    const kept = rows.filter((row) => row.side !== "owe");
    setRows(kept);
    // Another total: what the checks found belonged to the old one.
    setBefore(forgetComparedBefore);
    // Nothing typed is left to compare: back to the balances.
    if (summarizeRows(kept).totalCents === null) setStep(1);
  }

  function viewItemsToCheck() {
    if (isBusy || isSubmitting.current) return;
    reset();
    onViewItemsToCheck();
  }

  const noticePage = useReconcileValuesNoticePage({
    notice: valuesNotice,
    onDone: () => valuesNotice !== null && close(valuesNotice.after),
  });
  const footer = (
    <>
      <Notice
        visible={create.isError}
        onDismiss={() => create.reset()}
        wrapperStyle={styles.aboveFooterButton}
        testID="reconcile-error-notice"
      >
        {t("budgets.mutations.activity.error")}
      </Notice>
      <Notice
        visible={hasPointFailed}
        onDismiss={() => setPointFailed(false)}
        wrapperStyle={styles.aboveFooterButton}
        testID="reconcile-point-error-notice"
      >
        {t("home.checking.pointFailure")}
      </Notice>
      {step === 1 ? (
        <Button
          mode="contained"
          onPress={next}
          disabled={summary.totalCents === null}
        >
          {t("home.reconcile.accounts.compare")}
        </Button>
      ) : (
        comparison !== null && (
          <ReconcileCompareActions
            comparison={comparison}
            currency={currency}
            isBusy={isBusy}
            isRecordBlocked={isRereadStale}
            isRecording={create.isPending}
            onLeave={leave}
            onDismiss={() => setDismissed(true)}
            onRecord={record}
            onShowReasons={showReasons}
          />
        )
      )}
    </>
  );

  return (
    <>
      <FormModal
        // Never two modals at once: the form steps aside for « Choisir ».
        isVisible={isVisible && !isSeparatedOpen}
        // Out of a replay, the scrim and ✕ go back to the step, typed values kept.
        onDismiss={
          noticePage !== null
            ? noticePage.done
            : isGuideRequested && guide !== null
              ? guide.skip
              : dismiss
        }
        onBack={
          noticePage !== null
            ? noticePage.done
            : guide === null
              ? back
              : guide.skip
        }
        isBusy={isBusy}
        // The guide has its own title; each step its own question below this name.
        title={guide === null ? t("home.reconcile.title") : undefined}
        hasBodyHeading={noticePage === null}
        footer={
          noticePage !== null
            ? noticePage.footer
            : guide === null
              ? footer
              : guide.footer
        }
        fillsHeight
        // Step 2 goes back to step 1 by its arrow; the scrim still leaves.
        showsBackButton={guide === null && noticePage === null && step === 2}
        showsCloseButton={guide === null && step === 1}
        headerAction={
          noticePage !== null ? undefined : guide !== null ? (
            guide.skipAction
          ) : (
            <IconButton
              icon="help-circle-outline"
              disabled={isBusy}
              onPress={() => {
                if (!isSubmitting.current) setGuideRequested(true);
              }}
              accessibilityLabel={t("home.reconcile.guide.help")}
              testID="reconcile-guide-help"
              style={styles.headerButton}
            />
          )
        }
      >
        {noticePage !== null && noticePage.body}
        {noticePage === null && guide !== null && guide.body}
        {noticePage === null && guide === null && step === 1 && (
          <ReconcileAccountsStep
            rows={accounts === undefined ? null : rows}
            summary={summary}
            currency={currency}
            leftRowIds={leftRowIds}
            focusRowId={focusRowId}
            onFocusTaken={() => setFocusRowId(null)}
            onChange={updateRow}
            onLeaveAmount={(id) => setLeftRowIds((ids) => new Set(ids).add(id))}
            onRemove={removeRow}
            onAddAccount={() => setAddOpen(true)}
            onAddOwe={() => addRow(freeRow(0, "owe"))}
            chosenNames={
              separated.length === 0 ? null : chosen.map(({ name }) => name)
            }
            onChooseSeparated={() => setSeparatedOpen(true)}
          />
        )}

        {noticePage === null && guide === null && comparison !== null && (
          <ReconcileCompareStep
            comparison={comparison}
            currency={currency}
            hasOwe={summary.hasOwe}
            oweTotal={oweTotal}
            checkingId={checkingId}
            isBusy={isBusy}
            isRereadFailed={isRereadStale}
            onRetryReread={() => void retryReread()}
            hasSeveralBalances={comparedBalances(rows).length > 1}
            onTakeGapMatch={takeGapMatch}
            onCheck={(row) => void check(row)}
            onRemoveOwe={removeOwe}
            onViewOthers={viewItemsToCheck}
            onAddOwe={addOwe}
          />
        )}
      </FormModal>
      {reasons !== null && (
        <ReconcileReasonsSheet
          // Closes with the comparison, when the month goes or the total is cleared.
          isVisible={isVisible && step === 2 && comparison !== null}
          reasons={reasons}
          currency={currency}
          onDismiss={() => setReasons(null)}
          onChoose={answerReasons}
        />
      )}
      <ReconcileSeparatedSheet
        isVisible={isSeparatedOpen && isVisible}
        onDismiss={() => {
          setSeparatedOpen(false);
          // A pointing done while nothing was chosen did not read them: they may be stale.
          if (chosen.length > 0) void retryReread();
        }}
        accounts={separated}
        chosenIds={chosenIds}
        onToggle={(id) => setChosen(id, !chosenIds.includes(id))}
        currency={currency}
      />
      <ReconcileAddAccountSheet
        isVisible={isAddOpen && isVisible}
        onDismiss={() => setAddOpen(false)}
        onChoose={choose}
        groups={addableGroups(accounts, rows, month?.budgetLines ?? [])}
      />
      <Notice
        visible={follow.isError}
        onDismiss={() => follow.reset()}
        testID="reconcile-follow-error-notice"
      >
        {t("home.reconcile.followFailed")}
      </Notice>
    </>
  );
}

const styles = StyleSheet.create({
  // The same 48dp as the sheet's own close button beside it.
  headerButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, margin: 0 },
  // A notice clears the footer's first button, one touch target tall.
  aboveFooterButton: { bottom: SPACING.md + TOUCH_TARGET },
});

/**
 * The figures before the first check of a comparison: the realized one struck
 * through, and the compared one that measures what the checks found.
 */
interface FiguresBeforeChecks {
  compared: number | null;
  realized: number;
}

// A new total keeps the struck figure; what was found
// waits for the next check (spec.md §4.2).
function forgetComparedBefore(
  before: FiguresBeforeChecks | null,
): FiguresBeforeChecks | null {
  return before && { ...before, compared: null };
}
