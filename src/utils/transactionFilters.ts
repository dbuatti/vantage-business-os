import { Transaction } from '@/types/finance';

export interface TransactionFilters {
  search: string;
  category: string;
  type: 'all' | 'income' | 'expense';
  work: 'all' | 'work' | 'personal';
  dateRange: {
    from: Date | undefined;
    to: Date | undefined;
  };
  minAmount: string;
  maxAmount: string;
}

export const createDefaultFilters = (): TransactionFilters => ({
  search: '',
  category: 'All',
  type: 'all',
  work: 'all',
  dateRange: { from: undefined, to: undefined },
  minAmount: '',
  maxAmount: '',
});

/** Every filter except the filter bar's own date range. */
export const countActiveFilters = (filters: TransactionFilters): number => {
  let count = 0;
  if (filters.search) count += 1;
  if (filters.category !== 'All') count += 1;
  if (filters.type !== 'all') count += 1;
  if (filters.work !== 'all') count += 1;
  if (filters.minAmount) count += 1;
  if (filters.maxAmount) count += 1;
  return count;
};

interface ApplyOptions {
  /** Skip the filter bar's date range (the caller is supplying its own scope). */
  ignoreDateRange?: boolean;
}

/**
 * Single source of truth for the Ledger filters, shared by the table and by
 * exports so "use current filters" cannot drift from what's on screen.
 */
export const applyTransactionFilters = (
  transaction: Transaction,
  filters: TransactionFilters,
  options: ApplyOptions = {},
): boolean => {
  const matchesSearch =
    !filters.search ||
    transaction.description?.toLowerCase().includes(filters.search.toLowerCase()) ||
    transaction.category_1?.toLowerCase().includes(filters.search.toLowerCase()) ||
    transaction.account_label?.toLowerCase().includes(filters.search.toLowerCase()) ||
    transaction.notes?.toLowerCase().includes(filters.search.toLowerCase());

  const matchesCategory = filters.category === 'All' || transaction.category_1 === filters.category;

  const matchesType =
    filters.type === 'all' ||
    (filters.type === 'income' && transaction.amount > 0) ||
    (filters.type === 'expense' && transaction.amount < 0);

  const matchesWork =
    filters.work === 'all' ||
    (filters.work === 'work' && transaction.is_work) ||
    (filters.work === 'personal' && !transaction.is_work);

  const matchesDateRange =
    options.ignoreDateRange ||
    ((!filters.dateRange.from || new Date(transaction.transaction_date) >= filters.dateRange.from) &&
      (!filters.dateRange.to || new Date(transaction.transaction_date) <= filters.dateRange.to));

  const matchesMinAmount = !filters.minAmount || Math.abs(transaction.amount) >= parseFloat(filters.minAmount);
  const matchesMaxAmount = !filters.maxAmount || Math.abs(transaction.amount) <= parseFloat(filters.maxAmount);

  return (
    matchesSearch &&
    matchesCategory &&
    matchesType &&
    matchesWork &&
    matchesDateRange &&
    matchesMinAmount &&
    matchesMaxAmount
  );
};