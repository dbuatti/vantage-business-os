import { Transaction } from '@/types/finance';

/** Column order is part of the export contract. */
export const EXPORT_COLUMNS = [
  'Date',
  'Description',
  'Category',
  'Amount',
  'Account',
  'Type',
  'Notes',
] as const;

/**
 * RFC 4180 quoting: quote only when the value contains a comma, a double
 * quote or a line break, and double up embedded quotes.
 */
export const escapeCsvCell = (value: string): string => {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
};

/** CRLF line endings and one trailing newline, per RFC 4180. */
export const buildCsv = (rows: string[][]): string =>
  `${rows.map(row => row.map(escapeCsvCell).join(',')).join('\r\n')}\r\n`;

export const toExportRow = (transaction: Transaction): string[] => {
  const amount = Number(transaction.amount);

  return [
    transaction.transaction_date ?? '',
    transaction.description ?? '',
    transaction.category_1 ?? '',
    Number.isFinite(amount) ? String(amount) : '',
    transaction.account_label ?? '',
    amount > 0 ? 'Income' : amount < 0 ? 'Expense' : '',
    transaction.notes ?? '',
  ];
};

export const buildExportCsv = (transactions: Transaction[]): string =>
  buildCsv([[...EXPORT_COLUMNS], ...transactions.map(toExportRow)]);

export const exportFileName = (start: string, end: string): string =>
  `vantage-transactions-${start}-to-${end}.csv`;