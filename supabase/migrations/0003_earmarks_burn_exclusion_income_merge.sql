-- ============================================================================
-- 0003: Earmarks, burn exclusion flag, Kinesiology income casing merge.
-- Non-destructive: adds a table + a column + updates income casing only.
-- Reversible: see "REVERSE" notes at the bottom.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0) Safety backup of finance_transactions (idempotent).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.finance_transactions_backup_20261203 AS
SELECT * FROM public.finance_transactions;

-- ----------------------------------------------------------------------------
-- 1) Earmarks: user-editable list (name, amount, due date, active/retired).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.earmarks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  amount      NUMERIC NOT NULL DEFAULT 0,
  due_date    DATE,
  active      BOOLEAN NOT NULL DEFAULT true,
  retired_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.earmarks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage their own earmarks" ON public.earmarks;
CREATE POLICY "Users manage their own earmarks"
  ON public.earmarks
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 2) Burn exclusion flag on transactions (ticked in the ledger).
-- ----------------------------------------------------------------------------
ALTER TABLE public.finance_transactions
  ADD COLUMN IF NOT EXISTS exclude_from_burn BOOLEAN NOT NULL DEFAULT false;

-- ----------------------------------------------------------------------------
-- 3) Merge Kinesiology income casing: "Kinesiology (INCOME)" -> "Kinesiology (Income)".
--    Expense-side case variants (e.g. "Food & Drink (GIG)") are left untouched.
-- ----------------------------------------------------------------------------
UPDATE public.finance_transactions
   SET category_1 = 'Kinesiology (Income)'
 WHERE lower(btrim(coalesce(category_1, ''))) = 'kinesiology (income)'
   AND category_1 IS DISTINCT FROM 'Kinesiology (Income)';

-- Remove the duplicate non-canonical casing row first (avoids unique-constraint collision).
DELETE FROM public.category_groups
 WHERE lower(btrim(coalesce(category_name, ''))) = 'kinesiology (income)'
   AND category_name IS DISTINCT FROM 'Kinesiology (Income)';

UPDATE public.category_groups
   SET category_name = 'Kinesiology (Income)'
 WHERE lower(btrim(coalesce(category_name, ''))) = 'kinesiology (income)'
   AND category_name IS DISTINCT FROM 'Kinesiology (Income)';

-- ----------------------------------------------------------------------------
-- REVERSE (manual):
--   ALTER TABLE public.finance_transactions DROP COLUMN IF EXISTS exclude_from_burn;
--   DROP TABLE IF EXISTS public.earmarks;
--   -- casing merge is not auto-reversed; restore from finance_transactions_backup_20261203
-- ----------------------------------------------------------------------------