import { describe, it, expect } from 'vitest';
import { groupByWeek, summariseRange } from './weekly';

const txn = (
  transaction_date: string,
  amount: number,
  is_work = false,
) => ({ transaction_date, amount, is_work });

describe('groupByWeek', () => {
  it('buckets transactions into Monday–Sunday weeks, oldest first', () => {
    const rows = groupByWeek([
      txn('2026-11-03', -10), // Tue, week of 2 Nov
      txn('2026-10-28', -5),  // Wed, week of 26 Oct
      txn('2026-10-26', 100), // Mon, week of 26 Oct
    ]);

    expect(rows.map(r => r.weekStart)).toEqual(['2026-10-26', '2026-11-02']);
    expect(rows[0]).toMatchObject({ weekEnd: '2026-11-01', income: 100, expenses: 5, net: 95 });
    expect(rows[1]).toMatchObject({ weekEnd: '2026-11-08', income: 0, expenses: 10, net: -10 });
  });

  it('splits weeks on the Monday boundary, not the calendar month', () => {
    const rows = groupByWeek([txn('2026-11-01', -1), txn('2026-11-02', -2)]);

    expect(rows).toHaveLength(2);
    expect(rows[0].weekStart).toBe('2026-10-26');
    expect(rows[1].weekStart).toBe('2026-11-02');
  });

  it('sums income, expenses and computes the savings rate', () => {
    const [row] = groupByWeek([
      txn('2026-10-27', 1000),
      txn('2026-10-28', -250),
      txn('2026-10-29', -0.5),
    ]);

    expect(row.income).toBe(1000);
    expect(row.expenses).toBe(250.5);
    expect(row.net).toBeCloseTo(749.5);
    expect(row.savingsRate).toBeCloseTo(74.95);
    expect(row.transactionCount).toBe(3);
  });

  it('reports a null savings rate when a week has spend but no income', () => {
    const [row] = groupByWeek([txn('2026-10-28', -40)]);

    expect(row.income).toBe(0);
    expect(row.savingsRate).toBeNull();
  });

  it('splits work and personal spend', () => {
    const [row] = groupByWeek([
      txn('2026-10-27', -100, true),
      txn('2026-10-28', -25, false),
      txn('2026-10-29', 500, true),
    ]);

    expect(row.workExpenses).toBe(100);
    expect(row.personalExpenses).toBe(25);
    expect(row.workIncome).toBe(500);
    expect(row.personalIncome).toBe(0);
  });

  it('skips rows with a missing or invalid date', () => {
    const rows = groupByWeek([
      txn('', -10),
      txn('not-a-date', -10),
      txn('2026-10-28', -10),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].transactionCount).toBe(1);
  });

  it('labels a week that spans two months with both months', () => {
    const [row] = groupByWeek([txn('2026-10-28', -1)]);

    expect(row.label).toBe('26 Oct – 1 Nov 2026');
  });

  it('labels a week that straddles New Year with both years', () => {
    const [row] = groupByWeek([txn('2026-01-01', -1)]);

    expect(row.weekStart).toBe('2025-12-29');
    expect(row.label).toBe('29 Dec 2025 – 4 Jan 2026');
  });
});

describe('summariseRange', () => {
  const transactions = [
    txn('2026-10-26', -10), // Mon, first day of range
    txn('2026-11-01', -20), // Sun, last day of range
    txn('2026-11-02', -40), // outside
  ];

  it('includes both ends of the range', () => {
    const row = summariseRange(transactions, new Date(2026, 9, 26), new Date(2026, 10, 1));

    expect(row.expenses).toBe(30);
    expect(row.transactionCount).toBe(2);
  });

  it('returns an empty row when nothing falls inside the range', () => {
    const row = summariseRange(transactions, new Date(2026, 11, 1), new Date(2026, 11, 7));

    expect(row).toMatchObject({ income: 0, expenses: 0, net: 0, transactionCount: 0 });
    expect(row.savingsRate).toBeNull();
  });
});