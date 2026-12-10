"use client";

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/AuthProvider';
import { useSettings } from '@/components/SettingsProvider';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  Target, 
  Settings as SettingsIcon, 
  Loader2, 
  Calendar,
  Table as TableIcon,
  LayoutGrid,
  List,
  CalendarDays,
  CalendarRange,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  Zap,
  Clock,
  Brain,
  Search,
  Filter,
  Calculator,
  TrendingDown,
  Download,
  AlertCircle,
  Navigation,
  PieChart,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { 
  format, 
  startOfYear, 
  endOfYear, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  isSameDay, 
  isSameWeek, 
  isSameMonth, 
  parseISO,
  differenceInDays,
  subMonths
} from 'date-fns';
import { cn } from '@/lib/utils';
import { formatCurrency, downloadCSV } from '@/utils/format';
import MasterTrackerMatrix from '@/components/MasterTrackerMatrix';
import MasterTrackerGraphs from '@/components/MasterTrackerGraphs';
import BudgetDialog from '@/components/BudgetDialog';
import TrackerAIInsights from '@/components/TrackerAIInsights';
import TrackerDrilldown from '@/components/TrackerDrilldown';
import { showSuccess, showError } from '@/utils/toast';

const EXPENSE_GROUPS = [
  { name: 'Fixed Essentials', icon: '🏠', color: 'text-primary', bg: 'bg-primary/10' },
  { name: 'Flexible Essentials', icon: '🛒', color: 'text-warning', bg: 'bg-warning-bg' },
  { name: 'Business & Events', icon: '💼', color: 'text-info', bg: 'bg-info-bg' },
  { name: 'Sustenance', icon: '🍽️', color: 'text-profit', bg: 'bg-profit-bg' },
  { name: 'Wellness & Growth', icon: '🌱', color: 'text-ai', bg: 'bg-ai-bg' },
  { name: 'Lifestyle & Discretionary', icon: '🎭', color: 'text-danger', bg: 'bg-danger-bg' },
];

export type TrackerView = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface TrackerTransaction {
  id?: string;
  transaction_date: string;
  amount: number;
  category_1: string;
  category_2?: string;
  description: string;
  notes?: string;
}

export interface TrackerBudget {
  category_name: string;
  amount: number;
  month: number | null;
}

export interface TrackerCategoryGroup {
  category_name: string;
  group_name: string;
}

const MasterTracker = () => {
  const { session } = useAuth();
  const { selectedYear } = useSettings();
  const [transactions, setTransactions] = useState<TrackerTransaction[]>([]);
  const [categoryGroups, setCategoryGroups] = useState<TrackerCategoryGroup[]>([]);
  const [budgets, setBudgets] = useState<TrackerBudget[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBudgetDialog, setShowBudgetDialog] = useState(false);
  const [trackerView, setTrackerView] = useState<TrackerView>(() => {
    let saved = window.localStorage.getItem('master-tracker-view');
    // One-time migration: a saved 'weekly' preference is moved to 'monthly'.
    if (saved === 'weekly' && !window.localStorage.getItem('master-tracker-view-migrated-to-monthly')) {
      saved = 'monthly';
      try { window.localStorage.setItem('master-tracker-view', 'monthly'); } catch { /* ignore */ }
    }
    return saved === 'daily' || saved === 'weekly' || saved === 'monthly' || saved === 'yearly'
      ? (saved as TrackerView)
      : 'monthly';
  });
  const [selectedMonth, setSelectedMonth] = useState<Date>(() => {
    const saved = window.localStorage.getItem('master-tracker-month');
    if (saved) {
      const d = new Date(saved);
      if (!isNaN(d.getTime())) return startOfMonth(d);
    }
    return startOfMonth(new Date());
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [showOverBudgetOnly, setShowOverBudgetOnly] = useState(false);
  const [matrixFullscreen, setMatrixFullscreen] = useState(false);
  
  const matrixContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.localStorage.setItem('master-tracker-view', trackerView);
    // Mark the one-time weekly -> monthly migration as done once monthly is active.
    if (trackerView === 'monthly') {
      try { window.localStorage.setItem('master-tracker-view-migrated-to-monthly', '1'); } catch { /* ignore */ }
    }
  }, [trackerView]);

  useEffect(() => {
    window.localStorage.setItem('master-tracker-month', selectedMonth.toISOString());
  }, [selectedMonth]);

  // Drilldown state
  const [drilldown, setDrilldown] = useState<{
    open: boolean;
    category: string;
    periodLabel: string;
    txns: TrackerTransaction[];
    budget: number;
  }>({ open: false, category: '', periodLabel: '', txns: [], budget: 0 });

  const year = parseInt(selectedYear === 'All' ? new Date().getFullYear().toString() : selectedYear);
  const yearStart = useMemo(() => startOfYear(new Date(year, 0, 1)), [year]);
  const yearEnd = useMemo(() => endOfYear(new Date(year, 0, 1)), [year]);

  const fetchData = useCallback(async () => {
    try {
      const [txnsRes, groupsRes, budgetsRes] = await Promise.all([
        supabase
          .from('finance_transactions')
          .select('transaction_date, amount, category_1, category_2, description, notes')
          .gte('transaction_date', format(yearStart, 'yyyy-MM-dd'))
          .lte('transaction_date', format(yearEnd, 'yyyy-MM-dd'))
          .lt('amount', 0)
          .neq('category_1', 'Account'),
        supabase.from('category_groups').select('*'),
        supabase.from('budgets').select('*').eq('year', year)
      ]);

      setTransactions(txnsRes.data || []);
      setCategoryGroups(groupsRes.data || []);
      setBudgets(budgetsRes.data || []);
    } catch (error) {
      console.error("Error fetching master tracker data:", error);
      showError(error instanceof Error ? error.message : 'Failed to load tracker data');
    } finally {
      setLoading(false);
    }
  }, [yearStart, yearEnd, year]);

  useEffect(() => {
    if (session) fetchData();
    else setLoading(false);
  }, [session, selectedYear, fetchData]);

  const thermostatData = useMemo(() => {
    const today = selectedMonth;
    const catToGroup: Record<string, string> = {};
    categoryGroups.forEach(cg => { catToGroup[cg.category_name] = cg.group_name; });

    return EXPENSE_GROUPS.map(group => {
      const groupTxns = transactions.filter(t => {
        const tDate = parseISO(t.transaction_date);
        const isGroup = catToGroup[t.category_1] === group.name;
        if (!isGroup) return false;

        if (trackerView === 'daily') return isSameDay(tDate, today);
        if (trackerView === 'weekly') return isSameWeek(tDate, today, { weekStartsOn: 1 });
        if (trackerView === 'monthly') return isSameMonth(tDate, today);
        return true; // Yearly
      });

      const spent = groupTxns.reduce((s, t) => s + Math.abs(t.amount), 0);
      const yearlyBudget = budgets
        .filter(b => b.category_name === group.name && (b.month === 0 || b.month === null))
        .reduce((s, b) => s + b.amount, 0);

      let periodBudget = yearlyBudget;
      let daysRemaining = 1;

      if (trackerView === 'monthly') {
        periodBudget = yearlyBudget / 12;
        daysRemaining = Math.max(1, differenceInDays(endOfMonth(today), today));
      } else if (trackerView === 'weekly') {
        periodBudget = yearlyBudget / 52;
        daysRemaining = Math.max(1, differenceInDays(endOfWeek(today, { weekStartsOn: 1 }), today));
      } else if (trackerView === 'daily') {
        periodBudget = yearlyBudget / 365;
        daysRemaining = 1;
      } else {
        daysRemaining = Math.max(1, differenceInDays(endOfYear(today), today));
      }

      const remaining = periodBudget - spent;
      const percent = periodBudget > 0 ? (spent / periodBudget) * 100 : 0;
      const dailyBurn = remaining > 0 ? remaining / daysRemaining : 0;

      return { ...group, spent, budget: periodBudget, remaining, percent, dailyBurn };
    });
  }, [transactions, budgets, categoryGroups, trackerView, selectedMonth]);

  const matrixStats = useMemo(() => {
    const today = new Date();

    const inPeriod = (tDate: Date) => {
      if (trackerView === 'daily') return isSameDay(tDate, today);
      if (trackerView === 'weekly') return isSameWeek(tDate, today, { weekStartsOn: 1 });
      if (trackerView === 'monthly') return isSameMonth(tDate, today);
      return true; // Yearly
    };

    const totalSpent = transactions.reduce(
      (s, t) => inPeriod(parseISO(t.transaction_date)) ? s + Math.abs(t.amount) : s,
      0
    );
    const yearlyBudget = budgets.reduce((s, b) => s + b.amount, 0);

    let totalBudget = yearlyBudget;
    let daysInPeriod = 1;
    let daysRemaining = 1;
    let periodLabel = 'Year to date';

    if (trackerView === 'monthly') {
      totalBudget = yearlyBudget / 12;
      daysInPeriod = differenceInDays(endOfMonth(today), startOfMonth(today)) + 1;
      daysRemaining = Math.max(1, differenceInDays(endOfMonth(today), today));
      periodLabel = `This month`;
    } else if (trackerView === 'weekly') {
      totalBudget = yearlyBudget / 52;
      daysInPeriod = 7;
      daysRemaining = Math.max(1, differenceInDays(endOfWeek(today, { weekStartsOn: 1 }), today));
      periodLabel = 'This week';
    } else if (trackerView === 'daily') {
      totalBudget = yearlyBudget / 365;
      daysInPeriod = 1;
      daysRemaining = 1;
      periodLabel = 'Today';
    } else {
      const yearStartDate = startOfYear(new Date(year, 0, 1));
      const yearEndDate = endOfYear(new Date(year, 0, 1));
      daysInPeriod = Math.max(1, differenceInDays(yearEndDate, yearStartDate) + 1);
      daysRemaining = Math.max(1, differenceInDays(yearEndDate, today));
    }

    const remaining = totalBudget - totalSpent;
    const percentUtilized = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;
    const avgSpend = totalSpent / daysInPeriod;

    return { totalSpent, totalBudget, remaining, percentUtilized, avgSpend, daysRemaining, periodLabel };
  }, [transactions, budgets, trackerView, year]);

  const handleCellClick = (category: string, periodLabel: string, txns: TrackerTransaction[], budget: number) => {
    setDrilldown({ open: true, category, periodLabel, txns, budget });
  };

  const scrollMatrixToMonth = useCallback((target: Date) => {
    if (!matrixContainerRef.current) return;
    const container = matrixContainerRef.current.querySelector('.overflow-x-auto, .overflow-auto');
    if (!container) return;

    if (trackerView === 'monthly') {
      const monthIndex = target.getMonth();
      const totalWidth = container.scrollWidth;
      const visibleWidth = container.clientWidth;
      const scrollPos = (totalWidth / 12) * monthIndex - (visibleWidth / 2);
      container.scrollTo({ left: Math.max(0, scrollPos), behavior: 'smooth' });
    }
  }, [trackerView]);

  useEffect(() => {
    scrollMatrixToMonth(selectedMonth);
  }, [selectedMonth, trackerView, scrollMatrixToMonth]);

  useEffect(() => {
    if (!matrixFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMatrixFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [matrixFullscreen]);

  const jumpToCurrent = () => {
    scrollMatrixToMonth(new Date());
    showSuccess('Jumped to current period');
  };

  const goToPrevMonth = () => setSelectedMonth(prev => subMonths(startOfMonth(prev), 1));
  const goToNextMonth = () => setSelectedMonth(prev => subMonths(startOfMonth(prev), -1));
  const goToCurrentMonth = () => setSelectedMonth(startOfMonth(new Date()));

  const exportMatrix = () => {
    const headers = ['Date', 'Description', 'Category', 'Amount', 'Notes'];
    const rows = transactions.map(t => [
      t.transaction_date,
      t.description,
      t.category_1,
      t.amount.toString(),
      t.notes || ''
    ]);
    downloadCSV(headers, rows, `Master_Tracker_${year}_${trackerView}.csv`);
    showSuccess('Matrix data exported to CSV');
  };

  if (loading) return (
    <div className="max-w-7xl mx-auto p-4 sm:p-8 space-y-10 pb-24 animate-pulse">
      <div className="flex justify-between">
        <div className="h-10 w-64 bg-muted rounded-xl" />
        <div className="h-10 w-48 bg-muted rounded-xl" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1,2,3,4].map(i => <div key={i} className="h-32 bg-muted rounded-2xl" />)}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {[1,2,3,4,5].map(i => <div key={i} className="h-52 bg-muted rounded-2xl" />)}
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-8 space-y-10 pb-24">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 animate-fade-in">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
            <div className="p-2.5 bg-primary rounded-xl text-primary-foreground shadow-lg shadow-primary/20">
              <Target className="w-7 h-7" />
            </div>
            Master Tracker {year}
          </h1>
          <p className="text-muted-foreground mt-1">Your financial command center for the year.</p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={exportMatrix} className="rounded-xl gap-2">
            <Download className="w-4 h-4" /> Export
          </Button>
          <Button variant="outline" onClick={() => setShowBudgetDialog(true)} className="rounded-xl gap-2">
            <SettingsIcon className="w-4 h-4" /> Set Budgets
          </Button>
          <Badge variant="outline" className={cn(
            "px-4 py-1.5 rounded-full font-bold text-sm",
            matrixStats.percentUtilized > 100 ? "bg-danger-bg text-danger border-danger-border" :
            matrixStats.percentUtilized >= 70 ? "bg-warning-bg text-warning border-warning-border" :
            "bg-profit-bg text-profit border-profit-border"
          )}>
            {matrixStats.percentUtilized > 100
              ? 'OVER BUDGET'
              : matrixStats.percentUtilized >= 70
                ? 'BUDGET TIGHT'
                : `${Math.round(100 - matrixStats.percentUtilized)}% UNDER BUDGET`}
          </Badge>
        </div>
      </header>

      {/* Period Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-slide-up">
        <Card className="border-0 shadow-xl bg-gradient-to-br from-primary to-primary/70 text-primary-foreground overflow-hidden relative">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.15),transparent_50%)]" />
          <CardContent className="p-5 relative">
            <p className="text-xs font-semibold uppercase tracking-wide opacity-70 mb-1">
              {matrixStats.periodLabel === 'Year to date' ? 'YTD Total Spent' : `${matrixStats.periodLabel} Spent`}
            </p>
            <p className="text-2xl font-bold">{formatCurrency(matrixStats.totalSpent)}</p>
            <p className="text-[10px] opacity-60 mt-1">Across all categories</p>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm bg-card overflow-hidden">
          <CardContent className="p-5">
            <p className="text-xs font-semibold text-muted-foreground mb-1">
              {matrixStats.periodLabel === 'Year to date' ? 'YTD Budget Target' : `${matrixStats.periodLabel} Budget`}
            </p>
            <p className="text-2xl font-bold">{formatCurrency(matrixStats.totalBudget)}</p>
            <p className="text-[10px] text-muted-foreground mt-1">Annual strategy total</p>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm bg-card overflow-hidden">
          <CardContent className="p-5">
            <p className="text-xs font-semibold text-muted-foreground mb-1">Remaining Buffer</p>
            <p className={cn("text-2xl font-bold", matrixStats.remaining >= 0 ? "text-profit" : "text-danger")}>
              {formatCurrency(matrixStats.remaining)}
            </p>
            <p className="text-[10px] text-muted-foreground mt-1">
              {trackerView === 'yearly' ? `For the rest of ${year}` : `For the rest of ${trackerView === 'daily' ? 'today' : matrixStats.periodLabel.toLowerCase()}`}
            </p>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm bg-card overflow-hidden">
          <CardContent className="p-5">
            <p className="text-xs font-semibold text-muted-foreground mb-1">Avg Daily Burn</p>
            <p className="text-2xl font-bold text-primary">{formatCurrency(matrixStats.avgSpend)}</p>
            <p className="text-[10px] text-muted-foreground mt-1">
              {trackerView === 'daily' ? 'Spending today' : `Per day this ${trackerView === 'monthly' ? 'month' : 'period'}`}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Shared period toggle */}
      <div className="flex justify-center">
        <div className="inline-flex items-center bg-muted/50 p-1 rounded-xl gap-1 shadow-sm">
          {([
            { value: 'daily', label: 'Daily', icon: CalendarDays },
            { value: 'weekly', label: 'Weekly', icon: CalendarRange },
            { value: 'monthly', label: 'Monthly', icon: Calendar },
            { value: 'yearly', label: 'Yearly', icon: Zap },
          ] as const).map(({ value, label, icon: Icon }) => (
            <Button
              key={value}
              variant={trackerView === value ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setTrackerView(value as TrackerView)}
              className="rounded-lg h-9 px-5 text-xs font-bold gap-2"
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </Button>
          ))}
        </div>
      </div>

      <Tabs defaultValue="matrix" className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <TabsList className="bg-muted/50 p-1 rounded-xl h-auto gap-1">
            <TabsTrigger value="matrix" className="rounded-lg gap-2 py-2 px-4">
              <TableIcon className="w-4 h-4" /> Matrix
            </TabsTrigger>
            <TabsTrigger value="visuals" className="rounded-lg gap-2 py-2 px-4">
              <PieChart className="w-4 h-4" /> Visuals
            </TabsTrigger>
            <TabsTrigger value="coach" className="rounded-lg gap-2 py-2 px-4">
              <Brain className="w-4 h-4" /> AI Coach
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 px-2 py-1.5 bg-muted/30 rounded-xl border">
              <button
                onClick={goToPrevMonth}
                className="p-1 rounded-lg hover:bg-muted transition-colors"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={goToCurrentMonth}
                className="text-xs font-bold min-w-[110px] text-center hover:text-primary transition-colors"
                title="Jump to current month"
              >
                {format(selectedMonth, 'MMMM yyyy')}
              </button>
              <button
                onClick={goToNextMonth}
                className="p-1 rounded-lg hover:bg-muted transition-colors"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <TabsContent value="matrix" className="space-y-8 animate-fade-in">
          {/* Financial Thermostat Section */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            {thermostatData.map((group) => (
              <Card key={group.name} className="border-0 shadow-sm hover:shadow-md transition-all group overflow-hidden">
                <CardContent className="p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <div className={cn("p-3 rounded-xl shadow-sm", group.bg, group.color)}>
                      <span className="text-2xl">{group.icon}</span>
                    </div>
                    <div className="text-right">
                      <p className={cn(
                        "text-lg font-bold",
                        group.percent > 100 ? "text-danger" : group.percent >= 70 ? "text-warning" : "text-profit"
                      )}>
                        {Math.round(group.percent)}%
                      </p>
                      <p className="text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">Utilized</p>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1">{group.name}</p>
                    <p className="text-2xl font-bold tracking-tight">{formatCurrency(group.spent)}</p>
                    <p className="text-[10px] text-muted-foreground">of {formatCurrency(group.budget)} target</p>
                  </div>

                  <div className="space-y-2">
                    <Progress 
                      value={group.percent} 
                      className={cn("h-2", group.percent > 100 ? "[&>div]:bg-danger" : group.percent >= 70 ? "[&>div]:bg-warning" : "[&>div]:bg-profit")}
                    />
                    <div className="flex items-center justify-between text-[10px] font-semibold">
                      <span className="text-muted-foreground">Left:</span>
                      <span className={cn(group.remaining >= 0 ? "text-profit" : "text-danger")}>
                        {formatCurrency(group.remaining)}
                      </span>
                    </div>
                    {group.remaining > 0 && trackerView !== 'daily' && (
                      <div className="pt-2 border-t border-dashed flex justify-between items-center">
                        <span className="text-[9px] font-semibold text-muted-foreground uppercase">Daily Allowance:</span>
                        <span className="text-[10px] font-bold text-primary">{formatCurrency(group.dailyBurn)}/day</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Matrix Section */}
          {matrixFullscreen ? createPortal(
            <div className="fixed inset-0 z-[100] bg-background flex flex-col animate-fade-in overscroll-contain">
              {/* Pinned toolbar */}
              <div className="shrink-0 flex flex-col gap-3 lg:flex-row lg:items-center justify-between border-b bg-muted/30 px-4 md:px-6 py-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-primary/10 text-primary">
                    <TableIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <CardTitle className="text-lg font-bold tracking-tight">The Matrix</CardTitle>
                    <CardDescription className="text-xs font-medium text-muted-foreground">
                      Historical breakdown by category
                    </CardDescription>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2.5 px-3 py-1.5 bg-muted/50 rounded-xl border text-[10px] font-bold uppercase tracking-tighter text-muted-foreground">
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-profit" /> On Track</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-warning" /> Tight</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-danger" /> Over</span>
                  </div>
                  <Button variant="outline" size="sm" onClick={jumpToCurrent} className="rounded-xl gap-2 h-9 text-xs font-bold">
                    <Navigation className="w-3.5 h-3.5" /> Jump to Current
                  </Button>

                  <div className="flex items-center space-x-2 bg-muted/50 px-3 py-1.5 rounded-xl border">
                    <Switch 
                      id="over-budget-fullscreen" 
                      checked={showOverBudgetOnly} 
                      onCheckedChange={setShowOverBudgetOnly} 
                    />
                    <Label htmlFor="over-budget-fullscreen" className="text-xs font-bold uppercase tracking-tighter cursor-pointer flex items-center gap-1.5">
                      <AlertCircle className="w-3 h-3 text-danger" />
                      Over Budget Only
                    </Label>
                  </div>

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                    <Input 
                      placeholder="Search categories..." 
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 h-9 rounded-xl w-48 bg-muted/50 border-0 text-xs font-bold"
                    />
                  </div>
                  <Button size="sm" onClick={() => setMatrixFullscreen(false)} className="rounded-xl gap-2 h-9 text-xs font-bold">
                    <Minimize2 className="w-3.5 h-3.5" /> Exit Fullscreen
                  </Button>
                </div>
              </div>

              {/* Matrix fills remaining height, scrolls internally */}
              <div className="flex-1 min-h-0 overflow-hidden p-4 md:p-6 overscroll-contain" ref={matrixContainerRef}>
                <MasterTrackerMatrix 
                  transactions={transactions} 
                  budgets={budgets} 
                  categoryGroups={categoryGroups}
                  year={year}
                  view={trackerView}
                  searchQuery={searchQuery}
                  showOverBudgetOnly={showOverBudgetOnly}
                  fullscreen
                  highlightMonth={selectedMonth}
                  onCellClick={handleCellClick}
                />
              </div>
            </div>,
            document.body
          ) : (
            <div className="space-y-6" ref={matrixContainerRef}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-2">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                    <TableIcon className="w-6 h-6" />
                  </div>
                  <div>
                    <CardTitle className="text-xl font-bold tracking-tight">The Matrix</CardTitle>
                    <CardDescription className="text-xs font-medium text-muted-foreground">
                      Historical breakdown by category
                    </CardDescription>
                  </div>
                </div>
                 
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2.5 px-3 py-1.5 bg-muted/50 rounded-xl border text-[10px] font-bold uppercase tracking-tighter text-muted-foreground">
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-profit" /> On Track</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-warning" /> Tight</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-danger" /> Over</span>
                  </div>
                  <Button variant="outline" size="sm" onClick={jumpToCurrent} className="rounded-xl gap-2 h-9 text-xs font-bold">
                    <Navigation className="w-3.5 h-3.5" /> Jump to Current
                  </Button>

                  <div className="flex items-center space-x-2 bg-muted/50 px-3 py-1.5 rounded-xl border">
                    <Switch 
                      id="over-budget" 
                      checked={showOverBudgetOnly} 
                      onCheckedChange={setShowOverBudgetOnly} 
                    />
                    <Label htmlFor="over-budget" className="text-xs font-bold uppercase tracking-tighter cursor-pointer flex items-center gap-1.5">
                      <AlertCircle className="w-3 h-3 text-danger" />
                      Over Budget Only
                    </Label>
                  </div>

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                    <Input 
                      placeholder="Search categories..." 
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 h-9 rounded-xl w-48 bg-muted/50 border-0 text-xs font-bold"
                    />
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setMatrixFullscreen(true)} className="rounded-xl gap-2 h-9 text-xs font-bold">
                    <Maximize2 className="w-3.5 h-3.5" /> Fullscreen
                  </Button>
                </div>
              </div>

              <Card className="border-0 shadow-sm bg-card overflow-hidden">
                <CardContent className="p-0">
                  <MasterTrackerMatrix 
                    transactions={transactions} 
                    budgets={budgets} 
                    categoryGroups={categoryGroups}
                    year={year}
                    view={trackerView}
                    searchQuery={searchQuery}
                    showOverBudgetOnly={showOverBudgetOnly}
                    highlightMonth={selectedMonth}
                    onCellClick={handleCellClick}
                  />
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        <TabsContent value="visuals" className="animate-fade-in">
          <MasterTrackerGraphs 
            transactions={transactions}
            budgets={budgets}
            categoryGroups={categoryGroups}
            year={year}
            focusMonth={selectedMonth}
          />
        </TabsContent>

        <TabsContent value="coach" className="animate-fade-in">
          <TrackerAIInsights 
            transactions={transactions}
            categoryGroups={categoryGroups}
            budgets={budgets}
            year={year}
            focusMonth={selectedMonth}
          />
        </TabsContent>
      </Tabs>

      <BudgetDialog 
        open={showBudgetDialog} 
        onOpenChange={setShowBudgetDialog} 
        year={year}
        onSuccess={fetchData}
        existingBudgets={budgets}
      />

      <TrackerDrilldown 
        open={drilldown.open}
        onOpenChange={(open) => setDrilldown(prev => ({ ...prev, open }))}
        category={drilldown.category}
        periodLabel={drilldown.periodLabel}
        transactions={drilldown.txns}
        budget={drilldown.budget}
      />
    </div>
  );
};

export default MasterTracker;