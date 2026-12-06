"use client";

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/AuthProvider';
import { useSettings } from '@/components/SettingsProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/utils/format';
import { format, parseISO, subDays, startOfWeek, differenceInDays, addWeeks, addDays } from 'date-fns';
import {
  ShieldCheck, Wallet, TrendingDown, TrendingUp, Plus, Trash2, Calendar, Clock,
  ChevronDown, ChevronUp, Activity, AlertTriangle
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';

interface Account { name: string; type: 'asset' | 'liability'; }
interface Earmark {
  id: string; name: string; amount: number; due_date: string | null;
  active: boolean; retired_at: string | null;
}
interface Computed {
  totalAssets: number;
  totalLiabs: number;
  totalCash: number;
  activeEarmarks: number;
  unearmarked: number;
  weeklyBurn: number;
  meanBurn: number;
  medianBurn: number;
  runway: number;          // weeks, Infinity if no burn
  totalCashRunway: number; // weeks
  latestSnapshotDate: string | null;
  snapshotAgeDays: number | null;
  stale: boolean;
  burnExcludedCount: number;
  chartData: { label: string; income: number | null; burn: number | null }[];
  currentIncome: number | null;
  currentBurn: number | null;
}

const DEFAULT_ACCOUNTS: Account[] = [
  { name: 'In', type: 'asset' },
  { name: 'Daddy In', type: 'asset' },
  { name: 'Allowance Savings', type: 'asset' },
  { name: 'Spending', type: 'asset' },
  { name: 'Orange One', type: 'liability' },
];

const INCOME_CATEGORIES = new Set([
  'AIM', 'AMEB / Exams', 'Arranging', 'Carey', 'Choir', 'Corporate',
  'Event Ticket Sales', 'Gig', 'IT', 'Life Like', 'MT (Auditions/Rehearsals)',
  'Piano Backings', 'Private / Personal Projects', 'Teaching', 'VCA', 'VCASS',
  'Weddings', 'Kinesiology (Income)', 'Kinesiology (INCOME)', 'Wellbeing (Income)',
]);

const EXCLUDED_BURN_CATEGORIES = new Set(['Travel', 'Holiday']);

// Rent leaves as a transfer to the user's own account (category "Account"),
// which is otherwise excluded from burn. Treat these specific transfers as
// real expenses so the largest fixed cost is not silently dropped.
function isRentTransfer(t: Record<string, unknown>): boolean {
  const d = String(t.description || '').toLowerCase();
  const amt = Math.abs(Number(t.amount) || 0);
  // Only small, recurring transfers to the user's own rent/payment accounts.
  // Large self-transfers (savings movements) must stay excluded.
  if (amt > 500) return false;
  return d.includes('633123 196914') || d.includes('daniele.ezio@up.me') || d.includes('rent');
}

const BURN_WINDOW_KEY = 'am-i-okay-burn-window';
const BURN_METHOD_KEY = 'am-i-okay-burn-method';
const ACCOUNTS_KEY = 'am-i-okay-accounts';
const CACHE_KEY = 'am-i-okay-cache';

function loadAccounts(): Account[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) return parsed;
    }
  } catch { /* ignore */ }
  return DEFAULT_ACCOUNTS;
}
function loadBurnWindow(): number {
  try {
    const raw = localStorage.getItem(BURN_WINDOW_KEY);
    const n = raw ? parseInt(raw, 10) : NaN;
    if (!isNaN(n) && n > 0 && n <= 104) return n;
  } catch { /* ignore */ }
  return 26;
}
function loadBurnMethod(): 'mean' | 'median' {
  try {
    const raw = localStorage.getItem(BURN_METHOD_KEY);
    if (raw === 'median' || raw === 'mean') return raw;
  } catch { /* ignore */ }
  return 'mean';
}

function weekKey(d: Date): string {
  return format(startOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd');
}

function medianOf(arr: number[]): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const AmIOkayPanel = () => {
  const { session } = useAuth();
  const { snapshotWeekdayName } = useSettings();
  const [accounts, setAccounts] = useState<Account[]>(loadAccounts);
  const [burnWindow, setBurnWindow] = useState<number>(loadBurnWindow);
  const [burnMethod, setBurnMethod] = useState<'mean' | 'median'>(loadBurnMethod);

  const [earmarks, setEarmarks] = useState<Earmark[]>([]);
  const [transactions, setTransactions] = useState<Record<string, unknown>[]>([]);
  const [entries, setEntries] = useState<Record<string, unknown>[]>([]);

  const [computed, setComputed] = useState<Computed | null>(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const c = JSON.parse(raw);
        if (c?.data) return c.data as Computed;
      }
    } catch { /* ignore */ }
    return null;
  });
  const [cachedAt, setCachedAt] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const c = JSON.parse(raw);
        return c?.at ?? null;
      }
    } catch { /* ignore */ }
    return null;
  });
  const [loading, setLoading] = useState(!computed);
  const [refreshing, setRefreshing] = useState(false);

  // balance entry form
  const [showBalanceForm, setShowBalanceForm] = useState(false);
  const [balanceDate, setBalanceDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [balanceValues, setBalanceValues] = useState<Record<string, string>>({});
  const [savingBalances, setSavingBalances] = useState(false);

  // earmark form
  const [showEarmarkForm, setShowEarmarkForm] = useState(false);
  const [newEarmarkName, setNewEarmarkName] = useState('');
  const [newEarmarkAmount, setNewEarmarkAmount] = useState('');
  const [newEarmarkDue, setNewEarmarkDue] = useState('');

  // account manager
  const [showAccountMgr, setShowAccountMgr] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountType, setNewAccountType] = useState<'asset' | 'liability'>('asset');

  // persist settings
  useEffect(() => { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts)); }, [accounts]);
  useEffect(() => { localStorage.setItem(BURN_WINDOW_KEY, String(burnWindow)); }, [burnWindow]);
  useEffect(() => { localStorage.setItem(BURN_METHOD_KEY, burnMethod); }, [burnMethod]);

  const fetchAll = useCallback(async () => {
    if (!session) return;
    setRefreshing(true);
    try {
      const since = format(subDays(new Date(), 365), 'yyyy-MM-dd');
      // Paginate: PostgREST caps at 1000 rows per request.
      const allTxns: Record<string, unknown>[] = [];
      let from = 0;
      while (true) {
        const { data: page, error: tErr } = await supabase
          .from('finance_transactions')
          .select('transaction_date, amount, category_1, description, exclude_from_burn')
          .gte('transaction_date', since)
          .order('transaction_date', { ascending: false })
          .range(from, from + 999);
        if (tErr) throw tErr;
        if (!page || page.length === 0) break;
        allTxns.push(...(page as Record<string, unknown>[]));
        if (page.length < 1000) break;
        from += 1000;
      }
      const [eRes, emRes] = await Promise.all([
        supabase.from('finance_entries').select('id, date, account, amount, credit_was').order('date', { ascending: false }),
        supabase.from('earmarks').select('*').order('created_at', { ascending: true }),
      ]);
      setTransactions(allTxns);
      setEntries((eRes.data as Record<string, unknown>[]) || []);
      setEarmarks((emRes.data as unknown as Earmark[]) || []);
    } catch (err) {
      console.error('AmIOkay fetch error', err);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, [session]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // recompute whenever inputs change
  const recompute = useCallback(() => {
    const now = new Date();
    const assetAccounts = accounts.filter(a => a.type === 'asset');
    const liabAccounts = accounts.filter(a => a.type === 'liability');

    const latestFor = (name: string) => {
      const rows = entries.filter(e => e.account === name)
        .sort((a, b) => String(b.date).localeCompare(String(a.date)));
      return rows[0] || null;
    };

    const assetRows = assetAccounts.map(a => latestFor(a.name)).filter(Boolean) as Record<string, unknown>[];
    const liabRows = liabAccounts.map(a => latestFor(a.name)).filter(Boolean) as Record<string, unknown>[];

    const usedGranularAssets = assetRows.length > 0;
    const usedGranularLiabs = liabRows.length > 0;

    let totalAssets = 0;
    let totalLiabs = 0;
    let latestSnapshotDate: string | null = null;

    if (usedGranularAssets) {
      totalAssets = assetRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      assetRows.forEach(r => {
        if (!latestSnapshotDate || String(r.date) > latestSnapshotDate) latestSnapshotDate = String(r.date);
      });
    } else {
      const s = latestFor('Savings');
      if (s) { totalAssets = Number(s.amount) || 0; latestSnapshotDate = String(s.date); }
    }
    if (usedGranularLiabs) {
      totalLiabs = liabRows.reduce((s, r) => s + Math.abs(Number(r.credit_was ?? r.amount) || 0), 0);
      liabRows.forEach(r => {
        if (!latestSnapshotDate || String(r.date) > latestSnapshotDate) latestSnapshotDate = String(r.date);
      });
    } else {
      const c = latestFor('Credit');
      if (c) {
        totalLiabs = Math.abs(Number(c.credit_was ?? c.amount) || 0);
        if (!latestSnapshotDate || String(c.date) > latestSnapshotDate) latestSnapshotDate = String(c.date);
      }
    }

    const totalCash = totalAssets - totalLiabs;
    const activeEarmarksList = earmarks.filter(e => e.active);
    const activeEarmarks = activeEarmarksList.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const unearmarked = totalCash - activeEarmarks;

    // burn: last burnWindow weeks, weekly totals
    const windowStart = subDays(now, burnWindow * 7);
    const weeklyMap = new Map<string, number>();
    // seed all weeks with 0
    for (let i = 0; i < burnWindow; i++) {
      const wk = startOfWeek(subDays(now, i * 7), { weekStartsOn: 1 });
      weeklyMap.set(format(wk, 'yyyy-MM-dd'), 0);
    }
    let burnExcludedCount = 0;
    transactions.forEach(t => {
      const d = parseISO(String(t.transaction_date));
      if (d < windowStart) return;
      const amt = Number(t.amount) || 0;
      if (amt >= 0) return;
      const cat = String(t.category_1 || '');
      // Rent transfers are categorised "Account"; include them as real spend.
      if (cat === 'Account' && !isRentTransfer(t)) return;
      if (EXCLUDED_BURN_CATEGORIES.has(cat)) return;
      if (t.exclude_from_burn) { burnExcludedCount++; return; }
      const wk = weekKey(d);
      if (weeklyMap.has(wk)) {
        weeklyMap.set(wk, (weeklyMap.get(wk) || 0) + Math.abs(amt));
      }
    });
    const weeklyValues = Array.from(weeklyMap.values());
    const meanBurn = weeklyValues.length ? weeklyValues.reduce((s, v) => s + v, 0) / weeklyValues.length : 0;
    const medianBurn = medianOf(weeklyValues);
    const weeklyBurn = burnMethod === 'median' ? medianBurn : meanBurn;

    const runway = weeklyBurn > 0 ? unearmarked / weeklyBurn : Infinity;
    const totalCashRunway = weeklyBurn > 0 ? totalCash / weeklyBurn : Infinity;

    // income chart: 52 weeks
    const chartWeeks = 52;
    const incomeMap = new Map<string, number>();
    const burnMap2 = new Map<string, number>();
    for (let i = 0; i < chartWeeks; i++) {
      const wk = startOfWeek(subDays(now, i * 7), { weekStartsOn: 1 });
      const k = format(wk, 'yyyy-MM-dd');
      incomeMap.set(k, 0);
      burnMap2.set(k, 0);
    }
    const chartStart = subDays(now, chartWeeks * 7);
    transactions.forEach(t => {
      const d = parseISO(String(t.transaction_date));
      if (d < chartStart) return;
      const amt = Number(t.amount) || 0;
      const cat = String(t.category_1 || '');
      const wk = weekKey(d);
      if (!incomeMap.has(wk)) return;
      if (amt > 0 && INCOME_CATEGORIES.has(cat)) {
        incomeMap.set(wk, (incomeMap.get(wk) || 0) + amt);
      } else if (amt < 0) {
        if (cat === 'Account' && !isRentTransfer(t)) return;
        if (EXCLUDED_BURN_CATEGORIES.has(cat)) return;
        if (t.exclude_from_burn) return;
        burnMap2.set(wk, (burnMap2.get(wk) || 0) + Math.abs(amt));
      }
    });
    // build rolling 4-week averages, oldest -> newest
    const weekKeysAsc = Array.from(incomeMap.keys()).sort();
    const incomeVals = weekKeysAsc.map(k => incomeMap.get(k) || 0);
    const burnVals = weekKeysAsc.map(k => burnMap2.get(k) || 0);
    const rollingIncome: (number | null)[] = incomeVals.map((_, i) => {
      if (i < 3) return null;
      const slice = incomeVals.slice(i - 3, i + 1);
      return slice.reduce((s, v) => s + v, 0) / 4;
    });
    const rollingBurn: (number | null)[] = burnVals.map((_, i) => {
      if (i < 3) return null;
      const slice = burnVals.slice(i - 3, i + 1);
      return slice.reduce((s, v) => s + v, 0) / 4;
    });
    const chartData = weekKeysAsc.map((k, i) => ({
      label: format(parseISO(k), 'MMM d'),
      income: rollingIncome[i] !== null ? Math.round((rollingIncome[i] as number) * 100) / 100 : null,
      burn: rollingBurn[i] !== null ? Math.round((rollingBurn[i] as number) * 100) / 100 : null,
    })).filter((_, i) => i >= 3);

    const lastIncome = rollingIncome[rollingIncome.length - 1];
    const lastBurn = rollingBurn[rollingBurn.length - 1];

    const snapshotAgeDays = latestSnapshotDate
      ? differenceInDays(now, parseISO(latestSnapshotDate))
      : null;
    const stale = snapshotAgeDays !== null && snapshotAgeDays > 14;

    const result: Computed = {
      totalAssets, totalLiabs, totalCash, activeEarmarks, unearmarked,
      weeklyBurn, meanBurn, medianBurn, runway, totalCashRunway,
      latestSnapshotDate, snapshotAgeDays, stale, burnExcludedCount,
      chartData, currentIncome: lastIncome, currentBurn: lastBurn,
    };
    setComputed(result);
    const at = Date.now();
    setCachedAt(at);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at, data: result })); } catch { /* ignore */ }
  }, [accounts, burnWindow, burnMethod, entries, transactions, earmarks]);

  useEffect(() => { if (entries.length || transactions.length || earmarks.length) recompute(); }, [entries, transactions, earmarks, accounts, burnWindow, burnMethod, recompute]);

  const handleSaveBalances = async () => {
    if (!session) return;
    setSavingBalances(true);
    try {
      const rows = accounts.map(a => {
        const val = parseFloat(balanceValues[a.name] || '0') || 0;
        const isLiab = a.type === 'liability';
        return {
          user_id: session.user.id,
          date: balanceDate,
          account: a.name,
          amount: isLiab ? -Math.abs(val) : val,
          credit_was: isLiab ? -Math.abs(val) : null,
          month_year: format(parseISO(balanceDate), 'MM/yyyy'),
        };
      });
      const { error } = await supabase.from('finance_entries').insert(rows);
      if (error) throw error;
      setShowBalanceForm(false);
      setBalanceValues({});
      await fetchAll();
    } catch (err) {
      console.error('save balances', err);
    } finally {
      setSavingBalances(false);
    }
  };

  const handleAddEarmark = async () => {
    if (!session || !newEarmarkName || !newEarmarkAmount) return;
    try {
      const { error } = await supabase.from('earmarks').insert({
        user_id: session.user.id,
        name: newEarmarkName,
        amount: parseFloat(newEarmarkAmount) || 0,
        due_date: newEarmarkDue || null,
        active: true,
      });
      if (error) throw error;
      setNewEarmarkName(''); setNewEarmarkAmount(''); setNewEarmarkDue('');
      setShowEarmarkForm(false);
      await fetchAll();
    } catch (err) { console.error('add earmark', err); }
  };

  const handleToggleEarmark = async (e: Earmark) => {
    try {
      const { error } = await supabase.from('earmarks').update({
        active: !e.active,
        retired_at: e.active ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      }).eq('id', e.id);
      if (error) throw error;
      await fetchAll();
    } catch (err) { console.error('toggle earmark', err); }
  };

  const handleDeleteEarmark = async (id: string) => {
    try {
      const { error } = await supabase.from('earmarks').delete().eq('id', id);
      if (error) throw error;
      await fetchAll();
    } catch (err) { console.error('delete earmark', err); }
  };

  const handleAddAccount = () => {
    if (!newAccountName.trim()) return;
    setAccounts(prev => [...prev, { name: newAccountName.trim(), type: newAccountType }]);
    setNewAccountName('');
  };

  const handleRemoveAccount = (name: string) => {
    setAccounts(prev => prev.filter(a => a.name !== name));
  };

  const runwayColor = (w: number) => {
    if (!isFinite(w)) return 'text-profit';
    if (w >= 12) return 'text-profit';
    if (w >= 6) return 'text-warning';
    return 'text-danger';
  };
  const runwayBg = (w: number) => {
    if (!isFinite(w)) return 'bg-profit-bg border-profit-border';
    if (w >= 12) return 'bg-profit-bg border-profit-border';
    if (w >= 6) return 'bg-warning-bg border-warning-border';
    return 'bg-danger-bg border-danger-border';
  };

  const recentSnapshots = useMemo(() => {
    const byDate = new Map<string, Record<string, unknown>[]>();
    for (const e of entries) {
      const d = String(e.date);
      if (!byDate.has(d)) byDate.set(d, []);
      byDate.get(d)!.push(e);
    }
    return Array.from(byDate.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 8);
  }, [entries]);

  const hasSnapshot = !!computed?.latestSnapshotDate;
  const noData = !hasSnapshot;

  // date covered until
  const coveredUntil = computed && isFinite(computed.runway)
    ? format(addDays(new Date(), Math.round(computed.runway * 7)), 'MMMM yyyy')
    : null;

  const oneWeekLess = computed && isFinite(computed.runway)
    ? (computed.runway - 1).toFixed(1)
    : null;

  const updatedAgo = cachedAt ? Math.round((Date.now() - cachedAt) / 60000) : null;

  return (
    <Card className={cn('border-2 shadow-xl overflow-hidden', computed ? runwayBg(computed.runway) : 'bg-card border-border')}>
      <CardContent className="p-6 sm:p-8 space-y-6">
        {/* Headline */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-muted-foreground" />
              <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Am I okay?</span>
              {refreshing && <span className="text-[10px] text-muted-foreground">refreshing…</span>}
            </div>
            {noData ? (
              <div className="space-y-2">
                <p className="text-3xl sm:text-5xl font-black tracking-tighter text-foreground">Enter balances</p>
                <p className="text-sm text-muted-foreground">Add your account balances to see runway.</p>
              </div>
            ) : (
              <div className={cn('transition-opacity', computed?.stale && 'opacity-30 grayscale')}>
                <p className={cn('text-5xl sm:text-7xl font-black tracking-tighter', computed?.stale ? 'text-muted-foreground' : runwayColor(computed!.runway))}>
                  {isFinite(computed!.runway) ? `${computed!.runway.toFixed(1)} WEEKS` : '∞ WEEKS'}
                </p>
                {coveredUntil && !computed?.stale && (
                  <p className="text-sm sm:text-base font-semibold text-muted-foreground mt-1">
                    You're covered until {coveredUntil}
                  </p>
                )}
                {computed!.stale && (
                  <div className="flex items-center gap-2 mt-3 text-warning">
                    <AlertTriangle className="w-5 h-5" />
                    <span className="text-sm font-bold">Balances {computed!.snapshotAgeDays} days old — enter fresh figures before trusting this number</span>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-col items-end gap-2">
            <Badge variant="outline" className="text-xs font-bold">
              {burnMethod === 'mean' ? 'Mean' : 'Median'} · {burnWindow}wk window
            </Badge>
            {cachedAt && (
              <span className="text-[10px] text-muted-foreground">Updated {updatedAgo}m ago</span>
            )}
          </div>
        </div>

        {!noData && computed && (
          <>
            <div className="text-sm font-medium text-muted-foreground">
              {oneWeekLess && `A week earning nothing takes this to ${oneWeekLess} weeks.`}
              {computed.burnExcludedCount > 0 && (
                <span className="ml-2 text-xs">({computed.burnExcludedCount} one-off txns excluded from burn)</span>
              )}
            </div>
            <div className="flex flex-wrap gap-4 text-xs">
              <div className="px-3 py-1.5 rounded-lg bg-background/60 border">
                <span className="text-muted-foreground">On total cash: </span>
                <span className={cn('font-bold', runwayColor(computed.totalCashRunway))}>
                  {isFinite(computed.totalCashRunway) ? `${computed.totalCashRunway.toFixed(1)} wks` : '∞'}
                </span>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-background/60 border">
                <span className="text-muted-foreground">Weekly burn: </span>
                <span className="font-bold">{formatCurrency(computed.weeklyBurn)}</span>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-background/60 border">
                <span className="text-muted-foreground">Unearmarked: </span>
                <span className="font-bold">{formatCurrency(computed.unearmarked)}</span>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-background/60 border">
                <span className="text-muted-foreground">Earmarks: </span>
                <span className="font-bold">{formatCurrency(computed.activeEarmarks)}</span>
              </div>
            </div>
          </>
        )}

        {/* Balance entry */}
        <div className="space-y-2">
          <Button variant="outline" size="sm" onClick={() => setShowBalanceForm(v => !v)} className="gap-2">
            <Wallet className="w-4 h-4" /> {showBalanceForm ? 'Hide' : 'Enter balances'}
          </Button>
          {showBalanceForm && (
            <div className="p-4 rounded-xl border bg-background/60 space-y-3">
              <div className="flex items-center gap-3">
                <Label className="text-xs">Date</Label>
                <Input type="date" value={balanceDate} onChange={e => setBalanceDate(e.target.value)} className="h-9 w-40" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {accounts.map(a => (
                  <div key={a.name} className="space-y-1">
                    <Label className="text-xs font-semibold">{a.name} <span className="text-muted-foreground">({a.type})</span></Label>
                    <Input
                      type="number" step="0.01"
                      placeholder="0.00"
                      value={balanceValues[a.name] || ''}
                      onChange={e => setBalanceValues(v => ({ ...v, [a.name]: e.target.value }))}
                      className="h-9"
                    />
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground italic">This is the only step that matters. Two minutes, same slot, after the transfers.</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={handleSaveBalances} disabled={savingBalances}>
                  {savingBalances ? 'Saving…' : 'Save snapshot'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowAccountMgr(v => !v)}>Manage accounts</Button>
              </div>
              {showAccountMgr && (
                <div className="p-3 rounded-lg border space-y-2">
                  <p className="text-xs font-bold text-muted-foreground">Accounts</p>
                  {accounts.map(a => (
                    <div key={a.name} className="flex items-center justify-between text-sm">
                      <span>{a.name} <span className="text-xs text-muted-foreground">({a.type})</span></span>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => handleRemoveAccount(a.name)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  ))}
                  <div className="flex gap-2 pt-2">
                    <Input placeholder="New account" value={newAccountName} onChange={e => setNewAccountName(e.target.value)} className="h-8 text-xs" />
                    <Select value={newAccountType} onValueChange={v => setNewAccountType(v as 'asset' | 'liability')}>
                      <SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="asset">Asset</SelectItem>
                        <SelectItem value="liability">Liability</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button size="sm" className="h-8" onClick={handleAddAccount}>Add</Button>
                  </div>
                </div>
              )}
              {/* Recent snapshots */}
              {recentSnapshots.length > 0 && (
                <div className="pt-2 space-y-1 border-t">
                  <p className="text-xs font-bold text-muted-foreground">Last {recentSnapshots.length} snapshots</p>
                  {recentSnapshots.map(([d, rows]) => (
                    <div key={d} className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-muted-foreground">{format(parseISO(d), 'MMM d, yyyy')}</span>
                      {rows.map(r => (
                        <span key={String(r.id)} className="px-1.5 py-0.5 rounded bg-muted/50">
                          {String(r.account)}: {formatCurrency(Number(r.amount) || 0)}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Earmarks */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Earmarks</p>
            <Button variant="ghost" size="sm" onClick={() => setShowEarmarkForm(v => !v)} className="gap-1 h-7 text-xs">
              <Plus className="w-3 h-3" /> Add
            </Button>
          </div>
          {showEarmarkForm && (
            <div className="p-3 rounded-xl border bg-background/60 space-y-2">
              <Input placeholder="Name (e.g. Tax provision)" value={newEarmarkName} onChange={e => setNewEarmarkName(e.target.value)} className="h-9" />
              <div className="flex gap-2">
                <Input type="number" step="0.01" placeholder="Amount" value={newEarmarkAmount} onChange={e => setNewEarmarkAmount(e.target.value)} className="h-9" />
                <Input type="date" value={newEarmarkDue} onChange={e => setNewEarmarkDue(e.target.value)} className="h-9" />
              </div>
              <Button size="sm" onClick={handleAddEarmark}>Save earmark</Button>
            </div>
          )}
          <div className="space-y-1">
            {earmarks.length === 0 && <p className="text-xs text-muted-foreground">No earmarks yet.</p>}
            {earmarks.map(e => (
              <div key={e.id} className={cn('flex items-center justify-between p-2 rounded-lg border text-sm', !e.active && 'opacity-50 line-through')}>
                <div className="flex flex-col">
                  <span className="font-semibold">{e.name}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {formatCurrency(Number(e.amount))}{e.due_date ? ` · due ${format(parseISO(e.due_date), 'MMM yyyy')}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => handleToggleEarmark(e)}>
                    {e.active ? 'Retire' : 'Reactivate'}
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleDeleteEarmark(e.id)}>
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Burn settings */}
        <div className="flex flex-wrap items-center gap-4 pt-2 border-t">
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground">Burn window (weeks)</Label>
            <Input type="number" min={4} max={104} value={burnWindow}
              onChange={e => setBurnWindow(Math.max(4, parseInt(e.target.value, 10) || 26))}
              className="h-8 w-20 text-xs" />
          </div>
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground">Burn method</Label>
            <Select value={burnMethod} onValueChange={v => setBurnMethod(v as 'mean' | 'median')}>
              <SelectTrigger className="h-8 w-24 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="mean">Mean</SelectItem>
                <SelectItem value="median">Median</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="text-xs text-muted-foreground">
            Mean: {computed ? formatCurrency(computed.meanBurn) : '—'} · Median: {computed ? formatCurrency(computed.medianBurn) : '—'}
          </div>
        </div>

        {/* Chart */}
        <div className="hidden sm:block space-y-2 pt-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">4-week rolling income vs burn (12 months)</p>
            {computed && (
              <div className="text-xs">
                <span className="text-profit font-bold">Income {computed.currentIncome !== null ? formatCurrency(computed.currentIncome) : '—'}</span>
                <span className="text-muted-foreground mx-2">·</span>
                <span className="text-danger font-bold">Burn {computed.currentBurn !== null ? formatCurrency(computed.currentBurn) : '—'}</span>
              </div>
            )}
          </div>
          <div className="h-64">
            {computed && computed.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={computed.chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={Math.floor(computed.chartData.length / 6)} />
                  <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v: number) => formatCurrency(v)} />
                  <Legend />
                  <Line type="monotone" dataKey="income" name="Income (4wk)" stroke="#10b981" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="burn" name="Burn (4wk)" stroke="#ef4444" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No chart data yet.</div>
            )}
          </div>
        </div>

        {/* Mobile collapsed values */}
        <div className="sm:hidden grid grid-cols-2 gap-3">
          <div className="p-3 rounded-lg border bg-background/60">
            <p className="text-[10px] text-muted-foreground">Income (4wk)</p>
            <p className="text-sm font-bold text-profit">{computed?.currentIncome !== null && computed?.currentIncome !== undefined ? formatCurrency(computed.currentIncome) : '—'}</p>
          </div>
          <div className="p-3 rounded-lg border bg-background/60">
            <p className="text-[10px] text-muted-foreground">Burn (4wk)</p>
            <p className="text-sm font-bold text-danger">{computed?.currentBurn !== null && computed?.currentBurn !== undefined ? formatCurrency(computed.currentBurn) : '—'}</p>
          </div>
        </div>

        {/* How to keep this accurate */}
        <div className="pt-2 border-t">
          <button
            type="button"
            onClick={() => setShowHelp(v => !v)}
            className="flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground"
          >
            {showHelp ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            How to keep this accurate
          </button>
          {showHelp && (
            <div className="mt-2 space-y-2 text-xs text-muted-foreground leading-relaxed">
              <p><span className="font-semibold text-foreground">Weekly ({snapshotWeekdayName}, 2 min) — the one that matters.</span> Enter the five balances. Runway is only as good as the last snapshot, and this is what the panel exists for. Fold it into the money review you already do.</p>
              <p><span className="font-semibold text-foreground">Monthly (5 min).</span> Export your ING CSV and drop it on the Ledger import zone. Dedup is automatic, so overlapping date ranges are fine. Do it when you send the monthly exports.</p>
              <p className="text-[11px] italic">Note: with monthly imports the right edge of the income/burn chart lags about four weeks. Import fortnightly if that bothers you. Runway is unaffected either way.</p>
              <p><span className="font-semibold text-foreground">When an earmark gets paid — press Retire the same day.</span> Kriya (1 Jan), Bhutan (Mar), tax (May). If you don't, the money leaves your balance and stays deducted as an earmark, so runway reads lower than it is. There's a "Retire" button next to each earmark.</p>
              <p><span className="font-semibold text-foreground">Quarterly.</span> Glance at whether a new income category has appeared that isn't in the included set. IT and Arranging were added this year; a new stream is silently missed by the income chart until you add it.</p>
              <p><span className="font-semibold text-foreground">After each deploy.</span> If you see "Failed to fetch dynamically imported module", hard-refresh (Cmd+Shift+R). That's the browser holding the old build's asset list — not a bug.</p>
              <p className="font-semibold text-foreground">The honest version: only the weekly balance entry is load-bearing. If you do nothing but type five numbers every {snapshotWeekdayName.toLowerCase()}, the panel stays true. Everything else degrades gracefully.</p>
            </div>
          )}
        </div>

        {loading && !computed && (
          <div className="text-xs text-muted-foreground">Loading…</div>
        )}
      </CardContent>
    </Card>
  );
};

export default AmIOkayPanel;