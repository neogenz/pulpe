-- Demo data for local development: last year and this year.
-- Local-only demo credentials: demo@pulpe.test / local-demo-only
--
-- From backend-nest/, use `bun run supabase:reset` (reset + encryption)
-- Then login with PIN: 1234

-- Ensure required extensions are available (already enabled on local Supabase,
-- but needed when seeding a remote branch database)
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;

TRUNCATE TABLE
  public.transaction,
  public.budget_line,
  public.monthly_budget,
  public.template_line,
  public.template,
  public.savings_goal,
  public.tag
CASCADE;

INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    recovery_sent_at,
    last_sign_in_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
) VALUES (
    '00000000-0000-0000-0000-000000000000',
    '11111111-1111-1111-8111-111111111111',
    'authenticated',
    'authenticated',
    'demo@pulpe.test',
    extensions.crypt('local-demo-only', extensions.gen_salt('bf')),
    current_timestamp,
    current_timestamp,
    current_timestamp,
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Pulpe Demo","vaultCodeConfigured":true}',
    current_timestamp,
    current_timestamp,
    '',
    '',
    '',
    ''
) ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (
    id,
    provider_id,
    user_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
) VALUES (
    gen_random_uuid(),
    gen_random_uuid(),
    '11111111-1111-1111-8111-111111111111',
    format('{"sub":"%s","email":"%s"}', '11111111-1111-1111-8111-111111111111', 'demo@pulpe.test')::jsonb,
    'email',
    current_timestamp,
    current_timestamp,
    current_timestamp
) ON CONFLICT (provider, provider_id) DO NOTHING;

INSERT INTO public.template (id, user_id, name, description, is_default)
VALUES (
  'aaaa1111-aaaa-1111-aaaa-111111111111',
  '11111111-1111-1111-8111-111111111111',
  'Budget Mensuel Standard',
  'Template de base pour un budget mensuel équilibré',
  true
);

INSERT INTO public.template_line (template_id, name, amount, kind, recurrence, description)
VALUES
  -- Revenus
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Salaire', 3500.00, 'income', 'fixed', 'Salaire mensuel net'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Freelance', 800.00, 'income', 'fixed', 'Revenus complémentaires'),

  -- Dépenses fixes
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Loyer', 1200.00, 'expense', 'fixed', 'Loyer appartement'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Assurance habitation', 25.00, 'expense', 'fixed', 'Assurance logement'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Internet', 39.99, 'expense', 'fixed', 'Fibre optique'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Mobile', 15.99, 'expense', 'fixed', 'Forfait téléphone'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Électricité', 85.00, 'expense', 'fixed', 'EDF'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Transport', 75.00, 'expense', 'fixed', 'Navigo'),

  -- Dépenses variables
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Courses', 400.00, 'expense', 'fixed', 'Alimentation et produits ménagers'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Restaurants', 150.00, 'expense', 'fixed', 'Sorties restaurant'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Loisirs', 100.00, 'expense', 'fixed', 'Cinéma, sorties, etc.'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Shopping', 200.00, 'expense', 'fixed', 'Vêtements et accessoires'),

  -- Épargne
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Épargne mensuelle', 500.00, 'saving', 'fixed', 'Livret A'),
  ('aaaa1111-aaaa-1111-aaaa-111111111111', 'Épargne vacances', 200.00, 'saving', 'fixed', 'Projet vacances été');

INSERT INTO public.template (id, user_id, name, description, is_default)
VALUES (
  'bbbb2222-bbbb-2222-bbbb-222222222222',
  '11111111-1111-1111-8111-111111111111',
  'Budget Étudiant',
  'Template adapté pour un budget étudiant serré',
  false
);

INSERT INTO public.template_line (template_id, name, amount, kind, recurrence, description)
VALUES
  -- Revenus
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Bourse CROUS', 550.00, 'income', 'fixed', 'Bourse échelon 5'),
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Job étudiant', 400.00, 'income', 'fixed', '10h/semaine'),
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Aide parents', 200.00, 'income', 'fixed', 'Aide familiale'),

  -- Dépenses
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Logement CROUS', 250.00, 'expense', 'fixed', 'Chambre universitaire'),
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Resto U', 150.00, 'expense', 'fixed', 'Repas universitaires'),
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Courses', 200.00, 'expense', 'fixed', 'Alimentation'),
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Transport', 25.00, 'expense', 'fixed', 'Abonnement bus'),
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Fournitures', 50.00, 'expense', 'fixed', 'Matériel scolaire'),
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Téléphone', 9.99, 'expense', 'fixed', 'Forfait 20Go'),
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Sorties', 80.00, 'expense', 'fixed', 'Loisirs étudiants'),

  -- Épargne
  ('bbbb2222-bbbb-2222-bbbb-222222222222', 'Épargne', 50.00, 'saving', 'fixed', 'Économies');

-- Every deadline falls after this year: no goal is late, and each of its months
-- may carry a contribution. The pace divides the contributions by the months
-- since `created_at`. A goal is six months old at least, so that January does
-- not show it empty.
INSERT INTO public.savings_goal (id, user_id, name, target_amount, target_date, status, created_at)
SELECT
  goal.id::uuid, '11111111-1111-1111-8111-111111111111', goal.name, goal.target_amount,
  make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int + goal.years_ahead, goal.month, 1),
  'ACTIVE',
  LEAST(date_trunc('year', CURRENT_DATE), date_trunc('month', CURRENT_DATE) - INTERVAL '6 months')
FROM (VALUES
  ('aaaaaaaa-1111-1111-8111-111111111111', 'Vacances Japon', 3000.00, 1, 8),
  ('aaaaaaaa-2222-2222-8222-222222222222', 'MacBook Pro', 2500.00, 1, 4),
  ('aaaaaaaa-3333-3333-8333-333333333333', 'Fond d''urgence', 5000.00, 2, 6)
) AS goal(id, name, target_amount, years_ahead, month);

-- The ids never change: the App Store captures open August of this year as
-- 22222222-0008-4026-a008-888888888888.
INSERT INTO public.monthly_budget (id, user_id, template_id, month, year, description)
SELECT
  format(year.id_pattern, lpad(month.number::text, 4, '0'),
    lpad(month.number::text, 3, '0'), repeat(to_hex(month.number), 12))::uuid,
  '11111111-1111-1111-8111-111111111111',
  'aaaa1111-aaaa-1111-aaaa-111111111111',
  month.number,
  year.number,
  format('Budget %s %s%s', month.name, year.number, month.note)
FROM (VALUES
  ('11111111-%s-4025-a%s-%s', EXTRACT(YEAR FROM CURRENT_DATE)::int - 1),
  ('22222222-%s-4026-a%s-%s', EXTRACT(YEAR FROM CURRENT_DATE)::int)
) AS year(id_pattern, number)
CROSS JOIN (VALUES
  (1, 'janvier', ' - Nouvelle année'),
  (2, 'février', ''),
  (3, 'mars', ''),
  (4, 'avril', ''),
  (5, 'mai', ''),
  (6, 'juin', ''),
  (7, 'juillet', ' - Vacances d''été'),
  (8, 'août', ' - Vacances'),
  (9, 'septembre', ' - Rentrée'),
  (10, 'octobre', ''),
  (11, 'novembre', ''),
  (12, 'décembre', ' - Fêtes de fin d''année')
) AS month(number, name, note);

INSERT INTO public.budget_line (budget_id, template_line_id, name, amount, kind, recurrence)
SELECT budget.id, line.id, line.name, line.amount, line.kind, line.recurrence
FROM public.monthly_budget budget
JOIN public.template_line line ON line.template_id = budget.template_id;

-- A goal without a linked prévision stays at 0. The months already over are
-- checked, the current one is left to check.
INSERT INTO public.budget_line
  (budget_id, savings_goal_id, name, amount, kind, recurrence, checked_at)
SELECT
  budget.id, goal.id::uuid, goal.line_name, goal.monthly_amount, 'saving', 'fixed',
  CASE
    WHEN make_date(budget.year, budget.month, 1) < date_trunc('month', CURRENT_DATE)
    THEN make_timestamptz(budget.year, budget.month, 5, 12, 0, 0)
  END
FROM public.monthly_budget budget
CROSS JOIN (VALUES
  ('aaaaaaaa-2222-2222-8222-222222222222', 'Épargne MacBook Pro', '250.00'),
  ('aaaaaaaa-1111-1111-8111-111111111111', 'Épargne Vacances Japon', '150.00'),
  ('aaaaaaaa-3333-3333-8333-333333333333', 'Épargne Fond d''urgence', '100.00')
) AS goal(id, line_name, monthly_amount)
JOIN public.savings_goal ON savings_goal.id = goal.id::uuid
WHERE make_date(budget.year, budget.month, 1) >= savings_goal.created_at;

-- One statement, because the Supabase CLI parses them all before it runs the
-- first: none can use a temporary table that another one creates.
WITH movement AS MATERIALIZED (
  SELECT
    gen_random_uuid() AS id,
    (EXTRACT(YEAR FROM CURRENT_DATE) - entry.years_ago || '-' || entry.at)::timestamptz AS date,
    entry.name, entry.amount, entry.kind, entry.category
  FROM (
    -- Last year, the same movements every month.
    SELECT 1, to_char(month.number, 'FM00') || monthly.at,
      monthly.name, monthly.amount, monthly.kind, monthly.category
    FROM unnest(ARRAY[
      'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
      'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
    ]) WITH ORDINALITY AS month(name, number)
    CROSS JOIN LATERAL (VALUES
      ('-05 09:00', 'Salaire ' || month.name, 3500.00, 'income', 'Salaire'),
      ('-01 08:00', 'Loyer ' || month.name, 1200.00, 'expense', 'Logement'),
      ('-01 07:00', 'Pass Navigo', 75.00, 'expense', 'Transport'),
      ('-05 10:00', 'Virement Livret A',
        CASE month.number WHEN 4 THEN 800.00 WHEN 7 THEN 200.00 WHEN 12 THEN 1000.00 ELSE 500.00 END,
        'saving', 'Épargne')
    ) AS monthly(at, name, amount, kind, category)
    WHERE monthly.name <> 'Pass Navigo' OR month.number NOT IN (7, 8)
    UNION ALL
    VALUES
      (1, '01-12 14:30', 'Projet freelance Site Web', 450.00, 'income', 'Freelance'),
      (1, '01-20 16:00', 'Projet freelance Logo', 350.00, 'income', 'Freelance'),
      (1, '01-03 10:00', 'Assurance habitation', 25.00, 'expense', 'Assurance'),
      (1, '01-05 11:00', 'Box Internet', 39.99, 'expense', 'Abonnements'),
      (1, '01-05 11:30', 'Forfait mobile', 15.99, 'expense', 'Abonnements'),
      (1, '01-08 09:00', 'EDF', 92.50, 'expense', 'Énergie'),
      (1, '01-02 18:30', 'Carrefour', 87.42, 'expense', 'Alimentation'),
      (1, '01-06 19:00', 'Monoprix', 45.20, 'expense', 'Alimentation'),
      (1, '01-07 10:30', 'Marché', 32.50, 'expense', 'Alimentation'),
      (1, '01-09 20:00', 'Franprix', 28.90, 'expense', 'Alimentation'),
      (1, '01-10 08:00', 'Boulangerie', 12.40, 'expense', 'Alimentation'),
      (1, '01-13 17:45', 'Carrefour', 95.30, 'expense', 'Alimentation'),
      (1, '01-15 18:15', 'Picard', 42.80, 'expense', 'Alimentation'),
      (1, '01-08 20:30', 'Restaurant japonais', 35.00, 'expense', 'Restaurant'),
      (1, '01-14 19:45', 'Pizzeria', 28.50, 'expense', 'Restaurant'),
      (1, '01-19 11:30', 'Brunch dimanche', 45.00, 'expense', 'Restaurant'),
      (1, '01-11 21:00', 'Cinéma', 12.90, 'expense', 'Loisirs'),
      (1, '01-18 20:00', 'Théâtre', 35.00, 'expense', 'Loisirs'),
      (1, '01-25 14:00', 'Musée', 15.00, 'expense', 'Loisirs'),
      (1, '01-04 15:30', 'H&M - Pull', 29.99, 'expense', 'Shopping'),
      (1, '01-12 16:45', 'Decathlon - Baskets', 59.99, 'expense', 'Shopping'),
      (1, '01-20 17:15', 'Zara - Pantalon', 49.99, 'expense', 'Shopping'),
      (1, '01-05 10:15', 'Épargne vacances', 200.00, 'saving', 'Épargne'),
      (1, '01-16 14:00', 'Réparation vélo', 65.00, 'expense', 'Divers'),
      (1, '01-22 18:00', 'Cadeau anniversaire', 45.00, 'expense', 'Cadeaux'),
      (1, '02-05 11:00', 'Box Internet', 39.99, 'expense', 'Abonnements'),
      (1, '02-05 11:30', 'Forfait mobile', 15.99, 'expense', 'Abonnements'),
      (1, '02-02 18:30', 'Carrefour', 102.30, 'expense', 'Alimentation'),
      (1, '02-03 10:30', 'Marché', 38.50, 'expense', 'Alimentation'),
      (1, '03-08 18:30', 'Courses Carrefour', 115.50, 'expense', 'Alimentation'),
      (1, '04-10 09:00', 'Prime trimestrielle', 1000.00, 'income', 'Prime'),
      (1, '07-03 10:00', 'Billets avion Japon', 1200.00, 'expense', 'Vacances'),
      (1, '07-15 16:00', 'Hôtel Tokyo', 800.00, 'expense', 'Vacances'),
      (1, '09-02 14:00', 'Fournitures bureau', 85.00, 'expense', 'Bureau'),
      (1, '11-28 15:00', 'Black Friday Shopping', 250.00, 'expense', 'Shopping'),
      (1, '12-20 09:00', 'Prime de fin d''année', 2000.00, 'income', 'Prime'),
      (1, '12-15 16:00', 'Cadeaux Noël', 450.00, 'expense', 'Cadeaux'),
      (1, '12-24 19:00', 'Réveillon', 180.00, 'expense', 'Fêtes'),
      (0, '01-05 09:00', 'Salaire Janvier', 3570.00, 'income', 'Salaire'),
      (0, '01-01 08:00', 'Loyer Janvier', 1224.00, 'expense', 'Logement'),
      (0, '01-01 07:00', 'Pass Navigo', 76.50, 'expense', 'Transport'),
      (0, '01-05 10:00', 'Virement Livret A', 510.00, 'saving', 'Épargne'),
      (0, '06-05 09:00', 'Salaire Juin', 3570.00, 'income', 'Salaire'),
      (0, '06-01 08:00', 'Loyer Juin', 1224.00, 'expense', 'Logement'),
      (0, '06-05 10:00', 'Virement Livret A', 510.00, 'saving', 'Épargne'),
      (0, '12-05 09:00', 'Salaire Décembre', 3570.00, 'income', 'Salaire'),
      (0, '12-20 09:00', 'Prime fin d''année', 2040.00, 'income', 'Prime'),
      (0, '12-01 08:00', 'Loyer Décembre', 1224.00, 'expense', 'Logement'),
      (0, '12-18 16:00', 'Cadeaux Noël', 500.00, 'expense', 'Cadeaux'),
      (0, '12-05 10:00', 'Virement Livret A', 1020.00, 'saving', 'Épargne')
  ) AS entry(years_ago, at, name, amount, kind, category)
), new_tag AS (
  INSERT INTO public.tag (user_id, name)
  SELECT DISTINCT '11111111-1111-1111-8111-111111111111'::uuid, category FROM movement
  RETURNING id, name
), new_transaction AS (
  INSERT INTO public.transaction (id, budget_id, name, amount, kind, transaction_date)
  SELECT movement.id, budget.id, movement.name, movement.amount,
    movement.kind::public.transaction_kind, movement.date
  FROM movement
  JOIN public.monthly_budget budget
    ON make_date(budget.year, budget.month, 1) = date_trunc('month', movement.date)
)
INSERT INTO public.transaction_tag (transaction_id, tag_id)
SELECT movement.id, new_tag.id
FROM movement
JOIN new_tag ON new_tag.name = movement.category;
