"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { angularUrl } from "@/lib/config";
import { formatMoney } from "@/lib/amount";
import {
  CALCULATOR_CHIPS,
  EMPTY_BUDGET,
  availableToSpend,
  chipLabel,
  parseAmount,
  removeLine,
  toggleChip,
  updateLineAmount,
  type BudgetInputs,
  type FixedField,
} from "@/lib/budgetCalculator";
import { DEFAULT_LOCALE } from "@/lib/i18n";
import { useVisitorCurrency } from "@/lib/visitorCurrency";

const FIELDS: { key: FixedField; label: string }[] = [
  { key: "income", label: "Revenus mensuels" },
  { key: "rent", label: "Loyer / Crédit" },
  { key: "insurance", label: "Assurance maladie" },
  { key: "phone", label: "Abonnement téléphonique" },
  { key: "internet", label: "Abonnement internet" },
  { key: "transport", label: "Transport" },
  { key: "leasing", label: "Leasing" },
];

const fieldClassName =
  "mt-1 w-full min-h-11 rounded-[var(--radius-card)] border border-text/10 bg-surface px-4 py-3 tabular-nums text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function RecapHighlightLine({
  label,
  amount,
}: {
  label: string;
  amount: string;
}) {
  return (
    <p className="flex justify-between gap-4 py-1.5 text-sm font-semibold text-text">
      <mark className="marker-highlight marker-highlight-drawn">{label}</mark>
      <mark className="marker-highlight marker-highlight-drawn tabular-nums">
        {amount}
      </mark>
    </p>
  );
}

export function BudgetCalculator() {
  const currency = useVisitorCurrency();
  const [inputs, setInputs] = useState<BudgetInputs>(EMPTY_BUDGET);
  const available = useMemo(() => availableToSpend(inputs), [inputs]);
  const isDeficit = available < 0;

  // The fields keep what the visitor typed and the sum reads it back, even an
  // amount typed before React was ready.
  const formRef = useRef<HTMLFormElement>(null);
  const readFields = () => {
    const fields =
      formRef.current?.querySelectorAll<HTMLInputElement>("[data-field]") ?? [];
    const amounts = Array.from(fields, (input) => [
      input.dataset.field,
      parseAmount(input.value),
    ]);
    setInputs((current) => ({ ...current, ...Object.fromEntries(amounts) }));
  };
  useEffect(readFields, []);

  const recapLines = [
    ...FIELDS.filter(
      (field) => field.key !== "income" && inputs[field.key] > 0,
    ).map((field) => ({
      id: field.key,
      label: field.label,
      amount: inputs[field.key],
    })),
    ...inputs.addedLines.filter((line) => line.amount > 0),
  ];

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start">
      <form
        ref={formRef}
        className="space-y-4"
        onInput={readFields}
        onSubmit={(event) => event.preventDefault()}
      >
        {FIELDS.map((field) => (
          <label key={field.key} className="block">
            <span className="text-sm font-semibold text-text">
              {field.label}
            </span>
            <input
              inputMode="decimal"
              data-field={field.key}
              className={fieldClassName}
            />
          </label>
        ))}
        <p className="text-sm font-semibold text-text">Ajouter d’un geste</p>
        <div className="flex flex-wrap gap-2">
          {CALCULATOR_CHIPS.map((chip) => {
            const selected = inputs.addedLines.some(
              (line) => line.id === chip.id,
            );
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  setInputs((current) => toggleChip(current, chip, currency))
                }
                className={`min-h-11 rounded-full border px-4 text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  selected
                    ? "border-primary bg-primary/8"
                    : "border-text/10 bg-surface hover:border-primary/40"
                }`}
              >
                +{chip.amount} {chipLabel(chip, currency)}
              </button>
            );
          })}
        </div>
        {inputs.addedLines.length > 0 ? (
          <ul className="space-y-2">
            {inputs.addedLines.map((line) => (
              <li
                key={line.id}
                className="flex flex-wrap items-center gap-2 rounded-[var(--radius-card)] border border-text/10 bg-surface px-3 py-2"
              >
                <span className="flex-1 basis-24 text-sm font-semibold text-text">
                  {line.label}
                </span>
                <input
                  inputMode="decimal"
                  defaultValue={line.amount}
                  aria-label={`Montant de ${line.label}`}
                  onChange={(event) =>
                    setInputs((current) =>
                      updateLineAmount(
                        current,
                        line.id,
                        parseAmount(event.target.value),
                      ),
                    )
                  }
                  className="min-h-11 w-28 rounded-[var(--radius-card)] border border-text/10 bg-surface px-3 tabular-nums text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
                <button
                  type="button"
                  aria-label={`Retirer ${line.label}`}
                  onClick={() =>
                    setInputs((current) => removeLine(current, line.id))
                  }
                  className="min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold text-text-secondary hover:text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </form>

      <div className="rounded-[var(--radius-large)] border border-text/10 bg-surface p-6 sm:p-8 lg:sticky lg:top-32">
        <div role="status">
          <p className="text-sm font-semibold text-text-secondary">
            Disponible
          </p>
          <p
            className={`mt-2 text-4xl font-bold tabular-nums tracking-[-0.035em] ${isDeficit ? "text-accent" : "text-primary"}`}
          >
            {formatMoney(available, currency)}
          </p>
        </div>
        {inputs.income > 0 || recapLines.length > 0 ? (
          <div className="mt-8">
            {inputs.income > 0 ? (
              <p className="flex justify-between gap-4 py-1.5 text-sm text-text-secondary">
                <span>Revenu</span>
                <span className="tabular-nums">
                  {formatMoney(inputs.income, currency)}
                </span>
              </p>
            ) : null}
            {recapLines.length > 0 ? (
              <ul className="mt-1" aria-label="Postes renseignés">
                {recapLines.map((line) => (
                  <li key={line.id}>
                    <RecapHighlightLine
                      label={line.label}
                      amount={formatMoney(line.amount, currency)}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {isDeficit ? (
          <p className="mt-4 text-sm text-text-secondary">
            Pas d’inquiétude — tu pourras ajuster tout ça après.
          </p>
        ) : null}
        <Button
          href={angularUrl("/signup", "calculateur_budget", DEFAULT_LOCALE)}
          className="mt-8"
          data-cta-name="projeter_12_mois"
          data-cta-location="calculateur"
          data-cta-destination="/signup"
        >
          Projette-le sur 12 mois
        </Button>
      </div>
    </div>
  );
}
