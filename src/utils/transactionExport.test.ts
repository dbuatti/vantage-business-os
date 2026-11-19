import { describe, it, expect } from 'vitest';
import {
  buildCsv,
  buildExportCsv,
  escapeCsvCell,
  EXPORT_COLUMNS,
  exportFileName,
  toExportRow,
} from './transactionExport';
import { Transaction } from '@/types/finance';

const base: Transaction = {
  week: 1,
  month_code: '01',
  month_name: 'January',
  transaction_date: '2026-01-05',
  account_identifier: '123',
  description: 'Coffee shop',
  credit: null,
  debit: -4.5,
  account_label: 'Credit Card',
  category_1: 'Coffee',
  category_2: '',
  is_work: false,
  amount: -4.5,
  notes: '',
  mmm_yyyy: 'Jan 2026',
};

describe('escapeCsvCell', () => {
  it('leaves plain values unquoted', () => {
    expect(escapeCsvCell('Coffee shop')).toBe('Coffee shop');
  });

  it('quotes values containing a comma', () => {
    expect(escapeCsvCell('Coffee, tea')).toBe('"Coffee, tea"');
  });

  it('doubles embedded quotes', () => {
    expect(escapeCsvCell('SQ *Bob\'s "Best"')).toBe('"SQ *Bob\'s ""Best"""');
  });

  it('quotes values containing a newline', () => {
    expect(escapeCsvCell('line one\nline two')).toBe('"line one\nline two"');
  });
});

describe('buildCsv', () => {
  it('joins with CRLF and ends with a newline', () => {
    expect(buildCsv([['a', 'b'], ['1', '2']])).toBe('a,b\r\n1,2\r\n');
  });
});

describe('toExportRow', () => {
  it('emits the columns in the required order', () => {
    expect(toExportRow(base)).toEqual([
      '2026-01-05',
      'Coffee shop',
      'Coffee',
      '-4.5',
      'Credit Card',
      'Expense',
      '',
    ]);
  });

  it('marks income as positive and labels it Income', () => {
    const row = toExportRow({ ...base, amount: 1250, description: 'Gig payment' });
    expect(row[3]).toBe('1250');
    expect(row[5]).toBe('Income');
  });

  it('keeps full descriptions and notes', () => {
    const description =
      'SQ *THE HUM - Visa Purchase - Receipt 105938In 1800595310 Date 31 Oct 2026 Card 420274xxxxxx8765';
    const row = toExportRow({ ...base, description, notes: 'FNH Byron immersion Oct-Nov 2026' });
    expect(row[1]).toBe(description);
    expect(row[6]).toBe('FNH Byron immersion Oct-Nov 2026');
  });
});

describe('buildExportCsv', () => {
  it('writes one header row followed by one row per transaction', () => {
    const csv = buildExportCsv([base, { ...base, amount: 10 }]);
    const lines = csv.trimEnd().split('\r\n');

    expect(lines[0]).toBe(EXPORT_COLUMNS.join(','));
    expect(lines).toHaveLength(3);
  });

  it('quotes cells that need it', () => {
    const csv = buildExportCsv([{ ...base, description: 'Coffee, tea' }]);
    expect(csv).toContain('"Coffee, tea"');
  });
});

describe('exportFileName', () => {
  it('uses the requested format', () => {
    expect(exportFileName('2026-01-01', '2026-11-19')).toBe(
      'vantage-transactions-2026-01-01-to-2026-11-19.csv',
    );
  });
});