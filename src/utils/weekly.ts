import { endOfWeek, format, isValid, parseISO, startOfWeek } from 'date-fns';

/** Monday-start weeks, matching the rest of the app (Time Glance, Master Tracker). */
const WEEK_OPTIONS = { weekStartsOn: 1 } as const;

export interface WeeklyTransaction {
  transaction_date: string;
  amount: number;
  is_work?: boolean;
}

export interface WeeklySummaryRow {
  /** Monday of the week, yyyy-MM-dd. */
  weekStart: string;
  /** Sunday of the week, yyyy-MM-dd. */
  weekEnd: string;
  /** Human label, e.g. "27 Oct – 2 Nov 2026". */
  label: string;
  income: number;
  expenses: number;
  net: number;
  /** (income - expenses) / income * 100, or null when there is no income to divide by. */
  savingsRate: number | null;
  workIncome: number;
  workExpenses: number;
  personalIncome: number;
  personalExpenses: number;
  transactionCount: number;
}

export const toDateKey = (date: Date): string => format(date, 'yyyy-MM-dd');

export const weekStartingKey = (date: Date): string =>
  toDateKey(startOfWeek(date, WEEK_OPTIONS));

const formatWeekLabel = (start: Date, end: Date): string => {
  // A week that straddles New Year's shows both years; otherwise only the end year.
  if (start.getFullYear() !== end.getFullYear()) {
    return `${format(start, 'd MMM yyyy')} – ${format(end, 'd MMM yyyy')}`;
  }
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const left = sameMonth ? format(start, 'd') : format(start, 'd MMM');
  return `${left} – ${format(end, 'd MMM yyyy')}`;
};

const emptyRow = (start: Date, end: Date): WeeklySummaryRow => ({
  weekStart: toDateKey(start),
  weekEnd: toDateKey(end),
  label: formatWeekLabel(start, end),
  income: 0,
  expenses: 0,
  net: 0,
  savingsRate: null,
  workIncome: 0,
  workExpenses: 0,
  personalIncome: 0,
  personalExpenses: 0,
  transactionCount: 0,
});

const addToRow = (row: WeeklySummaryRow, transaction: WeeklyTransaction) => {
  const amount = Number(transaction.amount);
  if (!Number.isFinite(amount)) return;

  const isWork = transaction.is_work === true;

  if (amount > 0) {
    row.income += amount;
    if (isWork) row.workIncome += amount;
    else row.personalIncome += amount;
  } else if (amount < 0) {
    const spent = Math.abs(amount);
    row.expenses += spent;
    if (isWork) row.workExpenses += spent;
    else row.personalExpenses += spent;
  } else {
    return;
  }

  row.transactionCount += 1;
  row.net = row.income - row.expenses;
  row.savingsRate = row.income > 0 ? ((row.income - row.expenses) / row.income) * 100 : null;
};

/** Fallback for rows whose transaction_date is missing or unparseable. */
const parseDate = (value: string): Date | null => {
  if (!value) return null;
  const date = parseISO(value);
  return isValid(date) ? date : null;
};

/**
 * Groups transactions into Monday–Sunday weeks, oldest first. Weeks with no
 * activity are omitted; use summariseRange for an empty week that still needs
 * a row (e.g. "this week so far" with zero spend).
 */
export function groupByWeek(transactions: WeeklyTransaction[]): WeeklySummaryRow[] {
  const weeks = new Map<string, WeeklySummaryRow>();

  transactions.forEach(transaction => {
    const date = parseDate(transaction.transaction_date);
    if (!date) return;

    const start = startOfWeek(date, WEEK_OPTIONS);
    const key = toDateKey(start);

    let row = weeks.get(key);
    if (!row) {
      row = emptyRow(start, endOfWeek(date, WEEK_OPTIONS));
      weeks.set(key, row);
    }
    addToRow(row, transaction);
  });

  return Array.from(weeks.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Totals for transactions whose date falls inside [start, end] (inclusive). */
export function summariseRange(
  transactions: WeeklyTransaction[],
  start: Date,
  end: Date,
): WeeklySummaryRow {
  const row = emptyRow(start, end);
  const from = toDateKey(start);
  const to = toDateKey(end);

  transactions.forEach(transaction => {
    if (!transaction.transaction_date) return;
    if (transaction.transaction_date < from || transaction.transaction_date > to) return;
    addToRow(row, transaction);
  });

  return row;
}