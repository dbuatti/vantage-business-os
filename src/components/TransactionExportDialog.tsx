"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import { cn } from '@/lib/utils';
import { buildExportCsv, EXPORT_COLUMNS, exportFileName } from '@/utils/transactionExport';
import { applyTransactionFilters, countActiveFilters, TransactionFilters } from '@/utils/transactionFilters';
import { Transaction } from '@/types/finance';

type RangeMode = 'ytd' | 'lastYear' | 'custom';

const RANGE_PRESETS: { value: RangeMode; label: string }[] = [
  { value: 'ytd', label: 'Year to date' },
  { value: 'lastYear', label: 'Last year' },
  { value: 'custom', label: 'Custom' },
];

const PAGE_SIZE = 1000;

interface TransactionExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Year from the header selector; drives the presets. */
  selectedYear: string;
  /** Filters currently applied in the Ledger, used by "Use current filters". */
  filters: TransactionFilters;
}

const TransactionExportDialog = ({
  open,
  onOpenChange,
  selectedYear,
  filters,
}: TransactionExportDialogProps) => {
  const today = useMemo(() => new Date(), []);
  const baseYear = useMemo(() => {
    if (selectedYear === 'All') return today.getFullYear();
    const parsed = parseInt(selectedYear, 10);
    return Number.isFinite(parsed) ? parsed : today.getFullYear();
  }, [selectedYear, today]);

  const [mode, setMode] = useState<RangeMode>('ytd');
  const [customStart, setCustomStart] = useState(() => format(today, 'yyyy-MM-dd'));
  const [customEnd, setCustomEnd] = useState(() => format(today, 'yyyy-MM-dd'));
  const [useCurrentFilters, setUseCurrentFilters] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const { startKey, endKey, error } = useMemo(() => {
    if (mode === 'custom') {
      const startDate = customStart ? new Date(`${customStart}T00:00:00`) : null;
      const endDate = customEnd ? new Date(`${customEnd}T00:00:00`) : null;
      const valid =
        !!startDate && !!endDate && !Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime());

      if (!valid) {
        return { startKey: '', endKey: '', error: 'Choose both a start and an end date' };
      }
      if (startDate! > endDate!) {
        return { startKey: '', endKey: '', error: 'Start date is after end date' };
      }
      return { startKey: format(startDate!, 'yyyy-MM-dd'), endKey: format(endDate!, 'yyyy-MM-dd'), error: '' };
    }

    const startOfYear = new Date(baseYear, 0, 1);
    const endOfYear = new Date(baseYear, 11, 31);

    if (mode === 'ytd') {
      const endDate = today < endOfYear ? today : endOfYear;
      return {
        startKey: format(startOfYear, 'yyyy-MM-dd'),
        endKey: format(endDate, 'yyyy-MM-dd'),
        error: '',
      };
    }

    const previousStart = new Date(baseYear - 1, 0, 1);
    const previousEnd = new Date(baseYear - 1, 11, 31);
    return {
      startKey: format(previousStart, 'yyyy-MM-dd'),
      endKey: format(previousEnd, 'yyyy-MM-dd'),
      error: '',
    };
  }, [mode, customStart, customEnd, baseYear, today]);

  const activeFilterCount = countActiveFilters(filters);
  const hasRange = !!startKey && !!endKey && !error;

  /** Every row in the range, oldest first, paginated past PostgREST's 1000-row cap. */
  const fetchRange = useCallback(async (): Promise<Transaction[]> => {
    const all: Transaction[] = [];

    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error: fetchError } = await supabase
        .from('finance_transactions')
        .select('*')
        .gte('transaction_date', startKey)
        .lte('transaction_date', endKey)
        .order('transaction_date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (fetchError) throw fetchError;

      const page = (data ?? []) as Transaction[];
      all.push(...page);
      if (page.length < PAGE_SIZE) break;
    }

    return all;
  }, [startKey, endKey]);

  // Load the range once per change; the count and the download share it, so the
  // number shown always matches what lands in the file.
  useEffect(() => {
    if (!open || !hasRange) {
      setRows(null);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setRows(null);
    setLoadError(null);

    fetchRange()
      .then(result => {
        if (!cancelled) setRows(result);
      })
      .catch((loadFailure: unknown) => {
        if (cancelled) return;
        setLoadError(loadFailure instanceof Error ? loadFailure.message : 'Could not load transactions');
      });

    return () => {
      cancelled = true;
    };
  }, [open, hasRange, fetchRange]);

  const visibleRows = useMemo(() => {
    if (rows === null) return null;
    if (!useCurrentFilters) return rows;
    return rows.filter(t => applyTransactionFilters(t, filters, { ignoreDateRange: true }));
  }, [rows, useCurrentFilters, filters]);

  const handleExport = async () => {
    if (!hasRange || exporting) return;

    setExporting(true);
    try {
      const exported =
        visibleRows ??
        (await fetchRange()).filter(t => !useCurrentFilters || applyTransactionFilters(t, filters, { ignoreDateRange: true }));

      if (exported.length === 0) {
        showError('No transactions match this range');
        return;
      }

      const csv = buildExportCsv(exported);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = exportFileName(startKey, endKey);
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Revoking synchronously can cancel the download in some browsers.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      showSuccess(`Exported ${exported.length} transaction${exported.length === 1 ? '' : 's'}`);
      onOpenChange(false);
    } catch (exportError) {
      showError(exportError instanceof Error ? exportError.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const countLabel = () => {
    if (error) return null;
    if (loadError) {
      return (
        <p className="flex items-center gap-1.5 text-xs font-medium text-danger">
          <AlertTriangle className="w-3.5 h-3.5" />
          {loadError}
        </p>
      );
    }
    if (visibleRows === null) {
      return (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Counting transactions…
        </p>
      );
    }
    return (
      <p className="text-xs text-muted-foreground">
        <span className="font-bold text-foreground">{visibleRows.length}</span> transaction
        {visibleRows.length === 1 ? '' : 's'} will be exported
        {useCurrentFilters && activeFilterCount > 0 && ' after current filters'}
      </p>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-primary/10">
              <FileSpreadsheet className="w-5 h-5 text-primary" />
            </div>
            Export transactions
          </DialogTitle>
          <DialogDescription>
            Downloads every transaction in the range as CSV — {EXPORT_COLUMNS.length} columns,
            including transfers.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <div className="space-y-2">
            <Label>Date range</Label>
            <div className="flex items-center gap-1 bg-muted rounded-xl p-1">
              {RANGE_PRESETS.map(preset => (
                <Button
                  key={preset.value}
                  type="button"
                  variant={mode === preset.value ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setMode(preset.value)}
                  className={cn('flex-1 rounded-lg h-8 text-xs font-semibold')}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>

          {mode === 'custom' ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="export-start" className="text-xs text-muted-foreground">From</Label>
                <Input
                  id="export-start"
                  type="date"
                  value={customStart}
                  onChange={e => setCustomStart(e.target.value)}
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="export-end" className="text-xs text-muted-foreground">To</Label>
                <Input
                  id="export-end"
                  type="date"
                  value={customEnd}
                  onChange={e => setCustomEnd(e.target.value)}
                  className="rounded-xl"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-muted/50 px-4 py-3 text-sm">
              {hasRange ? (
                <span className="font-medium">
                  {startKey} <span className="text-muted-foreground">→</span> {endKey}
                </span>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </div>
          )}

          <div className="flex items-start gap-3">
            <Checkbox
              id="export-current-filters"
              checked={useCurrentFilters}
              onCheckedChange={checked => setUseCurrentFilters(checked === true)}
              className="mt-0.5"
            />
            <div className="space-y-0.5">
              <Label htmlFor="export-current-filters" className="font-normal">
                Use current filters
              </Label>
              <p className="text-[11px] text-muted-foreground">
                {activeFilterCount > 0
                  ? `${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'} active in the Ledger will also apply.`
                  : 'No filters are active in the Ledger right now.'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Columns</Label>
            <div className="flex flex-wrap gap-1.5">
              {EXPORT_COLUMNS.map(column => (
                <Badge key={column} variant="outline" className="text-[10px] rounded-md font-medium">
                  {column}
                </Badge>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Amount is signed (income positive, expenses negative). Rows in the “Account” category
              are included.
            </p>
          </div>

          {countLabel()}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl" disabled={exporting}>
            Cancel
          </Button>
          <Button onClick={handleExport} className="rounded-xl gap-2" disabled={!hasRange || exporting}>
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {exporting ? 'Exporting…' : 'Export CSV'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default TransactionExportDialog;