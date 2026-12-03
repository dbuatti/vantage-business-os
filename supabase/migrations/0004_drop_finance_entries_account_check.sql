-- ============================================================================
-- 0004: Allow per-account balance snapshots in finance_entries.
--
-- The Am I okay panel reuses finance_entries to store one row per account
-- (In, Daddy In, Allowance Savings, Spending, Orange One, ...). The legacy
-- CHECK constraint only permitted 'Savings' / 'Credit', so those inserts
-- failed with "violates check constraint finance_entries_account_check".
--
-- Dropping the constraint is non-destructive: existing Weekly Log rows keep
-- working, and the panel can store granular account names.
-- ============================================================================
ALTER TABLE public.finance_entries
  DROP CONSTRAINT IF EXISTS finance_entries_account_check;

-- REVERSE (manual, only if you want the old restriction back):
-- ALTER TABLE public.finance_entries
--   ADD CONSTRAINT finance_entries_account_check
--   CHECK (account IN ('Savings', 'Credit'));
