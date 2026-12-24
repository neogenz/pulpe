/**
 * Rebuilds the local QA account behind the landing-page captures.
 *
 * Usage, from the repository root, with this worktree's backend on port 3000:
 *   bun --env-file=backend-nest/.env.local .agents/skills/refresh-pulpe-app-store-captures/scripts/landing-dataset.ts
 *
 * Every run deletes the QA user (its data cascades) and recreates it through the
 * real API, so the backend encrypts every amount and the PIN unlocks the vault.
 * Local only: it refuses any Supabase URL that is not on 127.0.0.1 or localhost.
 */
import { pbkdf2Sync } from 'node:crypto';

export const QA_EMAIL = 'landing-qa@pulpe.test';
export const QA_PASSWORD = 'landing-qa-local-only';
export const QA_PIN = '2468';

const SUPABASE_URL = process.env.SUPABASE_URL ?? '';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const ANON_KEY = process.env.SUPABASE_ANON_KEY ?? '';
const API_URL = process.env.PULPE_API_URL ?? 'http://127.0.0.1:3000/api/v1';

if (!SERVICE_ROLE_KEY || !ANON_KEY) {
  throw new Error('Run with bun --env-file=backend-nest/.env.local');
}
if (!['127.0.0.1', 'localhost'].includes(new URL(SUPABASE_URL).hostname)) {
  throw new Error(`Refusing a non-local Supabase: ${SUPABASE_URL}`);
}

const TEMPLATE_LINES = [
  { name: 'Salaire', amount: 3500, kind: 'income' },
  { name: 'Loyer', amount: 850, kind: 'expense' },
  { name: 'Assurance maladie', amount: 330, kind: 'expense' },
  { name: 'Courses', amount: 300, kind: 'expense' },
  { name: 'Transports', amount: 80, kind: 'expense' },
  { name: 'Téléphone', amount: 40, kind: 'expense' },
  { name: 'Épargne', amount: 500, kind: 'saving' },
] as const;

const ONE_OFF_EXPENSES = [
  { year: 2027, month: 7, name: 'Impôts', amount: 900 },
  { year: 2027, month: 8, name: 'Vacances', amount: 700 },
  { year: 2027, month: 12, name: 'Gros achat', amount: 1200 },
];

async function call<T>(
  url: string,
  init: RequestInit & { headers: Record<string, string> },
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${init.method ?? 'GET'} ${url} -> ${response.status} ${text}`);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

const admin = { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}` };

async function recreateUser(): Promise<void> {
  const { users } = await call<{ users: { id: string; email: string }[] }>(
    `${SUPABASE_URL}/auth/v1/admin/users?per_page=1000`,
    { headers: admin },
  );
  const existing = users.find((user) => user.email === QA_EMAIL);
  if (existing) {
    await call(`${SUPABASE_URL}/auth/v1/admin/users/${existing.id}`, {
      method: 'DELETE',
      headers: admin,
    });
  }
  await call(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: admin,
    body: JSON.stringify({ email: QA_EMAIL, password: QA_PASSWORD, email_confirm: true }),
  });
}

async function signIn(): Promise<string> {
  const session = await call<{ access_token: string }>(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: 'POST',
      headers: { apikey: ANON_KEY },
      body: JSON.stringify({ email: QA_EMAIL, password: QA_PASSWORD }),
    },
  );
  return session.access_token;
}

async function main(): Promise<void> {
  await recreateUser();
  const token = await signIn();
  const auth: Record<string, string> = { Authorization: `Bearer ${token}` };

  // Same vault bootstrap as a new iOS user: server salt, PBKDF2 of the PIN, then the
  // recovery-key setup that writes key_check (the generated recovery key is discarded).
  const salt = await call<{ salt: string; kdfIterations: number }>(`${API_URL}/encryption/salt`, {
    headers: auth,
  });
  const clientKey = pbkdf2Sync(
    QA_PIN,
    Buffer.from(salt.salt, 'hex'),
    salt.kdfIterations,
    32,
    'sha256',
  ).toString('hex');
  await call(`${API_URL}/encryption/setup-recovery`, {
    method: 'POST',
    headers: { ...auth, 'X-Client-Key': clientKey },
  });

  const api = { ...auth, 'X-Client-Key': clientKey };
  const post = <T>(path: string, body: unknown) =>
    call<T>(`${API_URL}${path}`, { method: 'POST', headers: api, body: JSON.stringify(body) });

  await call(`${API_URL}/users/profile`, {
    method: 'PUT',
    headers: api,
    body: JSON.stringify({ firstName: 'Camille', lastName: 'Rochat' }),
  });
  await call(`${API_URL}/users/settings`, {
    method: 'PUT',
    headers: api,
    body: JSON.stringify({ currency: 'CHF' }),
  });

  const template = await post<{ data: { template: { id: string } } }>('/budget-templates', {
    name: 'Mois type',
    isDefault: true,
    lines: TEMPLATE_LINES.map((line) => ({ ...line, recurrence: 'fixed', description: '' })),
  });

  // December 2026 (the current month when this dataset was written) through December 2027.
  const generated = await post<{
    data: { budgets: { id: string; month: number; year: number }[] };
  }>('/budgets/generate', {
    templateId: template.data.template.id,
    startMonth: 12,
    startYear: 2026,
    count: 13,
  });
  const budgetId = (year: number, month: number): string => {
    const budget = generated.data.budgets.find((b) => b.year === year && b.month === month);
    if (!budget) throw new Error(`Budget ${month}/${year} was not generated`);
    return budget.id;
  };

  for (const expense of ONE_OFF_EXPENSES) {
    await post('/budget-lines', {
      budgetId: budgetId(expense.year, expense.month),
      name: expense.name,
      amount: expense.amount,
      kind: 'expense',
      recurrence: 'one_off',
    });
  }

  // December 2026 looks lived-in: pay and rent pointed, a few pointed Réels.
  const december = budgetId(2026, 12);
  const { data: decemberDetails } = await call<{
    data: { budgetLines: { id: string; name: string }[] };
  }>(`${API_URL}/budgets/${december}/details`, { headers: api });
  const lineId = (name: string): string => {
    const line = decemberDetails.budgetLines.find((l) => l.name === name);
    if (!line) throw new Error(`December line ${name} is missing`);
    return line.id;
  };
  for (const name of ['Salaire', 'Loyer']) {
    await post(`/budget-lines/${lineId(name)}/toggle-check`, {});
  }
  const realised = [
    { day: 2, name: 'Migros', amount: 86.4, kind: 'expense', line: 'Courses' },
    { day: 3, name: 'Essence', amount: 68.5, kind: 'expense', line: null },
    { day: 4, name: 'Coop', amount: 54.2, kind: 'expense', line: 'Courses' },
    { day: 5, name: 'Restaurant', amount: 42, kind: 'expense', line: null },
  ];
  for (const item of realised) {
    const date = `2026-12-0${item.day}T12:00:00.000Z`;
    await post('/transactions', {
      budgetId: december,
      budgetLineId: item.line ? lineId(item.line) : null,
      name: item.name,
      amount: item.amount,
      kind: item.kind,
      transactionDate: date,
      checkedAt: date,
    });
  }

  await post('/savings-goals', {
    name: 'Vacances',
    targetAmount: 2400,
    targetDate: '2027-09-30',
    initialAmount: 1560,
  });

  const budgets = await call<{
    data: { month: number; year: number; remaining?: number; rollover?: number }[];
  }>(`${API_URL}/budgets`, { headers: api });
  for (const b of budgets.data.sort((x, y) => x.year - y.year || x.month - y.month)) {
    console.log(`${b.year}-${String(b.month).padStart(2, '0')} remaining=${b.remaining} rollover=${b.rollover}`);
  }
  console.log(`QA account ${QA_EMAIL} ready (PIN in this script).`);
}

await main();
