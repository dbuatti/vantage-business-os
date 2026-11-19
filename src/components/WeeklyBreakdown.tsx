"use client";

import React, { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CalendarRange,
  ArrowDownRight,
  ArrowUpRight,
  ArrowUpDown,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { endOfWeek, format, startOfWeek, subWeeks } from 'date-fns';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/utils/format';
import { groupByWeek, summariseRange, weekStartingKey, type WeeklySummaryRow } from '@/utils/weekly';
import { Transaction } from '@/types/finance';

interface WeeklyBreakdownProps {
  transactions: Transaction[];
}

const WEEK_OPTIONS = { weekStartsOn: 1 } as const;

const savingsColor = (rate: number | null) => {
  if (rate === null) return 'text-muted-foreground';
  if (rate >= 20) return 'text-profit';
  if (rate >= 0) return 'text-warning';
  return 'text-danger';
};

/** Change vs the previous period; goodDirection says which way is an improvement. */
const Delta = ({
  current,
  previous,
  goodDirection,
}: {
  current: number;
  previous: number;
  goodDirection: 'up' | 'down';
}) => {
  const diff = current - previous;
  if (diff === 0) return <span className="text-muted-foreground">no change</span>;

  const isGood = goodDirection === 'up' ? diff > 0 : diff < 0;
  const Arrow = diff > 0 ? ArrowUpRight : ArrowDownRight;

  return (
    <span className={cn('inline-flex items-center gap-0.5 font-bold', isGood ? 'text-profit' : 'text-danger')}>
      <Arrow className="w-3 h-3" />
      {formatCurrency(Math.abs(diff))}
      {previous > 0 && (
        <span className="font-medium opacity-70">
          ({Math.round((Math.abs(diff) / previous) * 100)}%)
        </span>
      )}
    </span>
  );
};

const WeeklyBreakdown = ({ transactions }: WeeklyBreakdownProps) => {
  const [newestFirst, setNewestFirst] = useState(true);

  const rows = useMemo(() => groupByWeek(transactions), [transactions]);
  const displayed = useMemo(
    () => (newestFirst ? [...rows].reverse() : rows),
    [rows, newestFirst],
  );

  const thisWeek = useMemo(() => {
    const today = new Date();
    return summariseRange(
      transactions,
      startOfWeek(today, WEEK_OPTIONS),
      endOfWeek(today, WEEK_OPTIONS),
    );
  }, [transactions]);

  const lastWeek = useMemo(() => {
    const start = subWeeks(startOfWeek(new Date(), WEEK_OPTIONS), 1);
    return summariseRange(transactions, start, endOfWeek(start, WEEK_OPTIONS));
  }, [transactions]);

  const currentWeekKey = weekStartingKey(new Date());

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, row) => ({
          income: acc.income + row.income,
          expenses: acc.expenses + row.expenses,
          net: acc.net + row.net,
          workExpenses: acc.workExpenses + row.workExpenses,
          personalExpenses: acc.personalExpenses + row.personalExpenses,
          transactionCount: acc.transactionCount + row.transactionCount,
        }),
        { income: 0, expenses: 0, net: 0, workExpenses: 0, personalExpenses: 0, transactionCount: 0 },
      ),
    [rows],
  );

  if (rows.length === 0) {
    return (
      <Card className="border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarRange className="w-5 h-5 text-primary" />
            Weekly Breakdown
          </CardTitle>
          <CardDescription>
            Import transactions, then this fills in one row per Monday–Sunday week.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* This week vs last week */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          { title: 'This week (so far)', row: thisWeek, previous: lastWeek },
          { title: 'Last week', row: lastWeek, previous: undefined },
        ].map(({ title, row, previous }) => (
          <Card key={title} className="border-0 shadow-sm">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{title}</p>
                <Badge variant="outline" className="text-[10px] rounded-lg">{row.label}</Badge>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground">Income</p>
                  <p className="text-lg font-bold text-profit">{formatCurrency(row.income)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground">Expenses</p>
                  <p className="text-lg font-bold text-danger">{formatCurrency(-row.expenses)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground">Net</p>
                  <p className={cn('text-lg font-bold', row.net >= 0 ? 'text-profit' : 'text-danger')}>
                    {formatCurrency(row.net)}
                  </p>
                </div>
              </div>

              {previous && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground border-t pt-3">
                  <span className="inline-flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" />
                    Income <Delta current={row.income} previous={previous.income} goodDirection="up" />
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <TrendingDown className="w-3 h-3" />
                    Spend <Delta current={row.expenses} previous={previous.expenses} goodDirection="down" />
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Week-by-week table */}
      <Card className="border-0 shadow-sm overflow-hidden">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarRange className="w-5 h-5 text-primary" />
                Weekly Breakdown
              </CardTitle>
              <CardDescription>
                {rows.length} active week{rows.length === 1 ? '' : 's'} · {totals.transactionCount} transactions ·
                Monday to Sunday, following your current filters
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setNewestFirst(prev => !prev)}
              className="rounded-xl gap-1.5"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              {newestFirst ? 'Newest first' : 'Oldest first'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="text-xs font-semibold">Week</TableHead>
                <TableHead className="text-right text-xs font-semibold">Income</TableHead>
                <TableHead className="text-right text-xs font-semibold">Expenses</TableHead>
                <TableHead className="text-right text-xs font-semibold">Net</TableHead>
                <TableHead className="text-right text-xs font-semibold">Savings</TableHead>
                <TableHead className="text-right text-xs font-semibold">Work</TableHead>
                <TableHead className="text-right text-xs font-semibold">Personal</TableHead>
                <TableHead className="text-right text-xs font-semibold">Txns</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayed.map((row: WeeklySummaryRow) => {
                const isCurrent = row.weekStart === currentWeekKey;
                return (
                  <TableRow key={row.weekStart} className={cn(isCurrent && 'bg-primary/5')}>
                    <TableCell className="text-sm">
                      <div className="flex items-center gap-2">
                        <span className={cn('font-medium', isCurrent && 'font-bold text-primary')}>{row.label}</span>
                        {isCurrent && (
                          <Badge variant="outline" className="text-[9px] rounded-md bg-primary/10 text-primary border-primary/20">
                            So far
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-sm text-profit tabular-nums">
                      {row.income > 0 ? formatCurrency(row.income) : '—'}
                    </TableCell>
                    <TableCell className="text-right text-sm text-danger tabular-nums">
                      {row.expenses > 0 ? formatCurrency(-row.expenses) : '—'}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right text-sm font-bold tabular-nums',
                        row.net >= 0 ? 'text-profit' : 'text-danger',
                      )}
                    >
                      {formatCurrency(row.net)}
                    </TableCell>
                    <TableCell className={cn('text-right text-sm font-bold tabular-nums', savingsColor(row.savingsRate))}>
                      {row.savingsRate === null ? '—' : `${row.savingsRate.toFixed(0)}%`}
                    </TableCell>
                    <TableCell className="text-right text-sm text-muted-foreground tabular-nums">
                      {row.workExpenses > 0 ? formatCurrency(row.workExpenses) : '—'}
                    </TableCell>
                    <TableCell className="text-right text-sm text-muted-foreground tabular-nums">
                      {row.personalExpenses > 0 ? formatCurrency(row.personalExpenses) : '—'}
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                      {row.transactionCount}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableCell className="text-sm font-bold">Total</TableCell>
                <TableCell className="text-right text-sm font-bold text-profit tabular-nums">
                  {formatCurrency(totals.income)}
                </TableCell>
                <TableCell className="text-right text-sm font-bold text-danger tabular-nums">
                  {formatCurrency(-totals.expenses)}
                </TableCell>
                <TableCell
                  className={cn(
                    'text-right text-sm font-bold tabular-nums',
                    totals.net >= 0 ? 'text-profit' : 'text-danger',
                  )}
                >
                  {formatCurrency(totals.net)}
                </TableCell>
                <TableCell className={cn('text-right text-sm font-bold tabular-nums', savingsColor(
                  totals.income > 0 ? ((totals.income - totals.expenses) / totals.income) * 100 : null,
                ))}>
                  {totals.income > 0
                    ? `${(((totals.income - totals.expenses) / totals.income) * 100).toFixed(0)}%`
                    : '—'}
                </TableCell>
                <TableCell className="text-right text-sm font-bold text-muted-foreground tabular-nums">
                  {formatCurrency(totals.workExpenses)}
                </TableCell>
                <TableCell className="text-right text-sm font-bold text-muted-foreground tabular-nums">
                  {formatCurrency(totals.personalExpenses)}
                </TableCell>
                <TableCell className="text-right text-xs font-bold text-muted-foreground tabular-nums">
                  {totals.transactionCount}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
};

export default WeeklyBreakdown;