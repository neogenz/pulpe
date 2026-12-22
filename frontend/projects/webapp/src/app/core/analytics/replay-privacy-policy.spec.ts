import {
  type Binary,
  type BindingPipe,
  Call,
  type Conditional,
  type LiteralMap,
  parseTemplate,
  PropertyRead,
  RecursiveAstVisitor,
  SafePropertyRead,
  type AST,
} from '@angular/compiler';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPLAY_MASKED_ATTRIBUTES } from './posthog-privacy-config';

// Session replay records every text and attribute that has no `ph-no-capture`
// ancestor (see .claude/rules/05-workflows-and-processes/posthog-privacy.md).
// This policy reads the templates and refuses the ones that would send an amount
// or something the user typed. It judges by the name of what is rendered, so a
// value hidden behind a neutral name still needs a human eye.
const PRIVATE_WORDS =
  /^(amounts?|annotation|balance|consumed|description|emails?|emoji|gap|initial|message|money|names?|query|remaining|sentence|signed|tags?|term|title|totals?|verdict)$/;
// `monthName` is public, `monthTotal` is not.
const AMOUNT_WORDS =
  /^(amounts?|balance|consumed|gap|money|remaining|totals?)$/;
const PUBLIC_WORDS =
  /^(count|day|error|has|icon|ids?|is|key|length|locale|max|month|native|period|year)$/;
// A reusable component does not know what it displays: its parent does, so an
// input with one of these names is checked where the parent binds it.
const CARRIER_WORDS = /^(label|message|text|title|verdict)$/;

/** `path identifier`: why this value may appear in a recording. */
const PUBLIC_VALUES: Record<string, string> = {
  'feature/auth/mcp-consent/mcp-consent.ts warning.title':
    'translated warning, names the connected app',
  'feature/budget-templates/components/template-list.ts emptyMessage':
    'translation',
  'feature/budget-templates/components/template-list.ts emptyTitle':
    'translation',
  'feature/budget-templates/create/create-template-page.ts pageTitle':
    'translation',
  'feature/budget-templates/details/template-detail.ts loadingMessage':
    'translation',
  'feature/budget-templates/details/template-detail.ts netBalanceLabel':
    'translation',
  'feature/budget-templates/list/template-list-page.ts title': 'route title',
  'feature/budget-templates/list/template-list-page.ts title.currentTitle':
    'route title',
  'feature/budget/budget-details/budget-details-page.html displayName':
    'month and year',
  'feature/budget/budget-details/components/budget-grid/budget-grid-mobile-card.ts progressMessage':
    'percentage; its amount branch is masked',
  'feature/budget/budget-details/components/budget-items-container.ts total':
    'count',
  'feature/budget/budget-details/transaction-import/transaction-import-dialog.ts failure.message':
    'localized API error',
  'feature/budget/budget-details/transaction-import/transaction-import-dialog.ts message':
    'localized API error',
  'feature/budget/budget-details/ui/linked-deletion-choice-dialog.ts data.title':
    'translation',
  'feature/budget/budget-list/budget-list-page.ts titleDisplay': 'route title',
  'feature/budget/budget-list/budget-list-page.ts titleDisplay.currentTitle':
    'route title',
  'feature/budget/budget-list/plan-budgets/plan-budgets-dialog.ts message':
    'localized API error',
  'feature/complete-profile/complete-profile-page.ts suggestion.name':
    'suggestion from the built-in catalog',
  'feature/complete-profile/complete-profile-page.ts total': 'number of steps',
  'feature/current-month/components/add-transaction-form.ts amount':
    'fixed quick amounts, the same for everyone',
  'feature/current-month/components/dashboard-recent-transactions.ts total':
    'count',
  'feature/current-month/components/dashboard-savings-summary.ts total':
    'count',
  'feature/current-month/components/dashboard-unchecked-forecasts.ts total':
    'count',
  'feature/maintenance/maintenance-page.ts statusMessage': 'translation',
  'feature/net-worth/components/asset-form-dialog.ts name':
    'suggestion from the built-in catalog',
  'feature/net-worth/components/net-worth-intro-dialog.ts pulpe-amount':
    'sample figures of the guide',
  'feature/net-worth/components/net-worth-update-scene.ts amountOnly':
    'sample figures of the guide',
  'feature/net-worth/components/net-worth-update-scene.ts pulpe-amount':
    'sample figures of the guide',
  'feature/net-worth/net-worth-page.ts title': 'route title',
  'feature/net-worth/net-worth-page.ts title.currentTitle': 'route title',
  'feature/savings-goals/detail/components/goal-generation-stop-dialog.ts messageParams':
    'count and month',
  'feature/savings-goals/detail/savings-goal-detail-page.ts verdict':
    'sentence with a month, no amount',
  'feature/savings-goals/list/savings-goals-list-page.ts title': 'route title',
  'feature/savings-goals/list/savings-goals-list-page.ts title.currentTitle':
    'route title',
  'feature/settings/connections/connection-setup.ts c.name':
    'name of an AI app from the built-in list',
  'feature/settings/connections/connection-setup.ts current.name':
    'name of an AI app from the built-in list',
  'feature/settings/connections/ui/connection-card.ts connection.clientName':
    'name of the connected app',
  'pattern/movement-effect/movement-effect-block.ts verdict':
    'icon name; its amounts are masked',
  'pattern/reconcile-accounts/reconcile-add-account-sheet.ts option.title':
    'translation',
  'pattern/reconcile-accounts/reconcile-compare-step.ts sentence':
    'words around a masked amount',
  'pattern/reconcile-accounts/reconcile-compare-step.ts view.gap':
    'sample figures, only the sign is read',
  'pattern/reconcile-accounts/reconcile-guide-scenes.ts amount':
    'sample figures of the guide',
  'pattern/reconcile-accounts/reconcile-guide-scenes.ts money':
    'sample figures of the guide',
  'pattern/reconcile-accounts/reconcile-reasons-sheet.ts title':
    'words around a masked amount',
  'ui/dashboard-hero/dashboard-hero.ts statusMessage': 'translation key',
  'ui/dialogs/processing-dialog.ts data.title':
    'translation; its detail is masked',
  'ui/entry-header/entry-header.ts name': 'icon name',
};

const PUBLIC_SNACKBARS: Record<string, string> = {
  'feature/budget-templates/budget-templates-dialog.service.ts message':
    'translation with a count of budgets',
  'feature/current-month/current-month.ts message':
    'translation or localized API error',
  'feature/settings/settings-page.ts saveMessage':
    'translation with a currency symbol',
  'feature/settings/settings-page.ts message': 'localized API error',
  'feature/net-worth/services/write-attempt.ts message': 'localized API error',
  'feature/savings-goals/detail/savings-goal-detail-page.ts message':
    'error message, holds no user data',
  'feature/savings-goals/list/savings-goals-list-page.ts message':
    'localized API error',
  'feature/settings/connections/connections.ts clientName':
    'name of the connected app',
  'feature/budget/budget-details/components/budget-items-container.ts computeSpreadSnackbarMessage':
    'counts of months',
  'feature/budget/budget-details/utils/budget-details-snackbar.utils.ts computeSpreadSnackbarMessage':
    'counts of months',
  'feature/budget/budget-details/utils/budget-details-snackbar.utils.ts message':
    'localized API error',
};

// `ng test` runs from the frontend project root.
const APP_ROOT = resolve(process.cwd(), 'projects/webapp/src/app');
const CHILD_KEYS = [
  'children',
  'branches',
  'cases',
  'groups',
  'empty',
  'placeholder',
  'loading',
  'error',
] as const;
/** Bindings that end up as a DOM attribute under the same name. */
const REFLECTED_PROPERTIES = /^(alt|href|id|placeholder|src|title)$/;
const ATTRIBUTE_BINDING = 1;

interface TemplateNode {
  readonly name?: string;
  readonly value?: AST & { ast?: AST };
  readonly attributes?: readonly { name: string; value: string }[];
  readonly inputs?: readonly { name: string; type: number; value: AST }[];
}

interface Component {
  readonly path: string;
  readonly selector: string | undefined;
  readonly inputs: ReadonlySet<string>;
  readonly nodes: readonly TemplateNode[];
}

/** Names whose value is displayed: a condition or a `length` displays nothing. */
class DisplayedNames extends RecursiveAstVisitor {
  readonly names: string[] = [];

  static of(ast: AST): string[] {
    const visitor = new DisplayedNames();
    visitor.visit(ast);
    return visitor.names;
  }

  override visitPropertyRead(ast: PropertyRead, context: unknown): void {
    this.#read(ast);
    if (ast.name !== 'length') super.visitPropertyRead(ast, context);
  }

  override visitSafePropertyRead(
    ast: SafePropertyRead,
    context: unknown,
  ): void {
    this.#read(ast);
    if (ast.name !== 'length') super.visitSafePropertyRead(ast, context);
  }

  // `{ amount: goalText() }`: the parameter says what the neutral name hides.
  override visitLiteralMap(ast: LiteralMap, context: unknown): void {
    for (const key of ast.keys) {
      if ('key' in key) this.names.push(key.key);
    }
    super.visitLiteralMap(ast, context);
  }

  /** Keeps the owner, so `suggestion.name` never excuses `transaction.name`. */
  #read({ name, receiver }: PropertyRead | SafePropertyRead): void {
    if (name === 'length') return;
    const owner = receiver instanceof Call ? receiver.receiver : receiver;
    const isOwned =
      owner instanceof PropertyRead || owner instanceof SafePropertyRead;
    this.names.push(isOwned ? `${owner.name}.${name}` : name);
  }

  override visitPipe(ast: BindingPipe, context: unknown): void {
    if (ast.name === 'appCurrency') this.names.push('amount');
    super.visitPipe(ast, context);
  }

  override visitConditional(ast: Conditional, context: unknown): void {
    this.visit(ast.trueExp, context);
    this.visit(ast.falseExp, context);
  }

  override visitBinary(ast: Binary, context: unknown): void {
    if (/^[<>=!]/.test(ast.operation)) return;
    if (ast.operation !== '&&') this.visit(ast.left, context);
    this.visit(ast.right, context);
  }
}

const words = (name: string) =>
  name.split(/(?=[A-Z])/).map((word) => word.toLowerCase());
const isPrivate = (path: string) => {
  const name = words(path.split('.').at(-1)!);
  if (AMOUNT_WORDS.test(name.at(-1)!)) return !/^(has|is)$/.test(name[0]);
  return (
    name.some((word) => PRIVATE_WORDS.test(word)) &&
    !name.some((word) => PUBLIC_WORDS.test(word))
  );
};
const isCarrier = (name: string) => CARRIER_WORDS.test(words(name).at(-1)!);
const isMaskedElement = (node: TemplateNode) =>
  (node.attributes ?? []).some(
    ({ name, value }) =>
      name === 'class' && value.split(/\s+/).includes('ph-no-capture'),
  );

/** Rendered in an overlay, out of reach of a mask on their parent. */
const OVERLAY_ELEMENTS = /^(mat-option|mat-menu)$/;

const childrenOf = (node: TemplateNode): TemplateNode[] =>
  CHILD_KEYS.flatMap((key) => (node as Record<string, unknown>)[key] ?? []).map(
    (child) => child as TemplateNode,
  );
const hasDescendant = (
  node: TemplateNode,
  matches: (child: TemplateNode) => boolean,
): boolean =>
  childrenOf(node).some(
    (child) => matches(child) || hasDescendant(child, matches),
  );

const SOURCES = readdirSync(APP_ROOT, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.(ts|html)$/.test(path) && !path.endsWith('.spec.ts'))
  .map((path) => ({
    path,
    source: readFileSync(`${APP_ROOT}/${path}`, 'utf8'),
  }));

function parseComponents(): Component[] {
  return SOURCES.flatMap(({ path, source }) => {
    const templates = path.endsWith('.html')
      ? [source]
      : [...source.matchAll(/\btemplate:\s*(?:`([^`]*)`|'([^']*)')/g)].map(
          (match) => match[1] ?? match[2],
        );
    return templates.map((template) => ({
      path,
      selector: /selector: '([^']+)'/.exec(source)?.[1],
      inputs: new Set(
        [...source.matchAll(/(\w+) = input[.<(]/g)].map((match) => match[1]),
      ),
      nodes: parseTemplate(template, path, { preserveWhitespaces: false })
        .nodes as unknown as TemplateNode[],
    }));
  });
}

/** Every `path identifier` a recording would show. */
function findRecordedPrivateValues(components: Component[]): Set<string> {
  const findings = new Set<string>();
  // selector → inputs that the component displays without masking them.
  const displayedInputs = new Map<string, Set<string>>();

  const report = (component: Component, ast: AST) => {
    for (const name of DisplayedNames.of(ast)) {
      if (component.inputs.has(name) && isCarrier(name)) {
        const selector = component.selector ?? '';
        displayedInputs.set(
          selector,
          (displayedInputs.get(selector) ?? new Set()).add(name),
        );
      } else if (isPrivate(name)) {
        findings.add(`${component.path} ${name}`);
      }
    }
  };

  const visit = (
    component: Component,
    node: TemplateNode,
    isParentMasked = false,
  ): void => {
    const isMasked =
      isMaskedElement(node) ||
      (isParentMasked && !OVERLAY_ELEMENTS.test(node.name ?? ''));
    if (!isMasked) reportNode(component, node);
    for (const child of childrenOf(node)) visit(component, child, isMasked);
  };

  const reportNode = (component: Component, node: TemplateNode): void => {
    if (node.value?.ast && !node.name) report(component, node.value);
    if (node.name === 'pulpe-amount') {
      findings.add(`${component.path} pulpe-amount`);
    }
    // The closed select repeats the text of its option, without its mask.
    if (
      node.name === 'mat-select' &&
      hasDescendant(node, isMaskedElement) &&
      !hasDescendant(node, ({ name }) => name === 'mat-select-trigger')
    ) {
      findings.add(`${component.path} mat-select without a trigger`);
    }
    for (const input of node.inputs ?? []) {
      const isRecordedAttribute =
        (input.type === ATTRIBUTE_BINDING ||
          REFLECTED_PROPERTIES.test(input.name)) &&
        !REPLAY_MASKED_ATTRIBUTES.has(input.name) &&
        !node.name?.includes('-');
      const isDisplayedByChild = displayedInputs
        .get(node.name ?? '')
        ?.has(input.name);
      if (isRecordedAttribute || isDisplayedByChild) {
        report(component, input.value);
      }
    }
  };

  // A carrier may hand its input to another carrier: read until nothing new.
  let known = -1;
  const size = () =>
    [...displayedInputs.values()].reduce((sum, names) => sum + names.size, 0);
  while (known < size()) {
    known = size();
    for (const component of components) {
      for (const node of component.nodes) visit(component, node);
    }
  }
  return findings;
}

/** Every `path identifier` passed to a snackbar whose panel replay records. */
function findRecordedSnackbars(): Set<string> {
  const findings = new Set<string>();
  for (const { path, source } of SOURCES) {
    for (const { index } of source.matchAll(/snackBar\s*\.open\(/gi)) {
      const call = source.slice(index, source.indexOf(');', index));
      if (/ph-no-capture|NAMED_TOAST_PANEL_CLASS/.test(call)) continue;
      const code = call.replace(/'[^']*'/g, '');
      for (const [name] of code.matchAll(/\b[a-z]\w*/gi)) {
        if (isPrivate(name)) findings.add(`${path} ${name}`);
      }
    }
  }
  return findings;
}

describe('replay privacy policy', () => {
  const components = parseComponents();
  const recorded = findRecordedPrivateValues(components);

  it('should mask every amount and user text that a template displays', () => {
    expect([...recorded].filter((value) => !(value in PUBLIC_VALUES))).toEqual(
      [],
    );
  });

  it('should never bind the masking class conditionally', () => {
    const conditional = SOURCES.filter(({ source }) =>
      source.includes('[class.ph-no-capture]'),
    ).map(({ path }) => path);

    expect(conditional).toEqual([]);
  });

  it('should mask every snackbar that shows an amount or user text', () => {
    expect(
      [...findRecordedSnackbars()].filter((v) => !(v in PUBLIC_SNACKBARS)),
    ).toEqual([]);
  });

  it('should not keep a public value that no template displays anymore', () => {
    expect(
      Object.keys(PUBLIC_VALUES).filter((value) => !recorded.has(value)),
    ).toEqual([]);
    expect(
      Object.keys(PUBLIC_SNACKBARS).filter(
        (value) => !findRecordedSnackbars().has(value),
      ),
    ).toEqual([]);
  });
});
