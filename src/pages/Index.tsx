"use client";

import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import AmIOkayPanel from '@/components/AmIOkayPanel';
import AnimatedNumber from '@/components/AnimatedNumber';
import SmartAlerts from '@/components/SmartAlerts';
import PageLoading from '@/components/PageLoading';

const CashFlowForecast = lazy(() => import('@/components/CashFlowForecast'));
import { 
  TrendingUp, 
  ListFilter, 
  Sparkles, 
  Briefcase, 
  Brain, 
  Zap, 
  Clock, 
  Sun, 
  Moon, 
  Coffee, 
  Info, 
  CalendarRange,
  ArrowUpRight,
  ArrowDownRight,
  CreditCard,
  CalendarCheck,
  ChevronRight,
  Target
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useAuth } from '@/components/AuthProvider';
import { useSettings } from '@/components/SettingsProvider';
import { useNavigate, Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { subMonths, format } from 'date-fns';
import { formatCurrency } from '@/utils/format';
import { showError } from '@/utils/toast';
import { Music, Calculator } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface DashboardTransaction {
  id: string;
  description: string;
  amount: number;
  transaction_date: string;
  category_1: string;
  is_work: boolean;
  notes?: string;
  business_stream?: string;
}

interface DashboardInvoice {
  id: string;
  status: string | null;
  total_amount: number | null;
  due_date?: string | null;
  invoice_date?: string | null;
}

interface TransactionSummary {
  totalTransactions: number;
  totalIncome: number;
  totalExpenses: number;
  net: number;
  recentTransactions: DashboardTransaction[];
  allTransactions: DashboardTransaction[];
  musicNet: number;
  kineNet: number;
}

interface BusinessStats {
  totalClients: number;
  outstandingAmount: number;
  recentInvoices: DashboardInvoice[];
  taxReadiness: number;
  burnRate: number;
  runway: number;
}

const Index = () => {
  const { session } = useAuth();
  const { selectedYear, snapshotWeekdayName } = useSettings();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [transactionSummary, setTransactionSummary] = useState<TransactionSummary | null>(null);
  const [businessStats, setBusinessStats] = useState<BusinessStats | null>(null);
  const [allInvoices, setAllInvoices] = useState<DashboardInvoice[]>([]);
  const navigate = useNavigate();

  const fetchTransactionSummary = useCallback(async () => {
    try {
      let query = supabase
        .from('finance_transactions')
        .select('id, description, amount, transaction_date, category_1, is_work, notes, business_stream')
        .neq('category_1', 'Account')
        .order('transaction_date', { ascending: false });

      if (selectedYear !== 'All') {
        query = query.gte('transaction_date', `${selectedYear}-01-01`).lte('transaction_date', `${selectedYear}-12-31`);
      }

      const { data, error } = await query;

      if (error) throw error;
      
      const totalIncome = (data || []).filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
      const totalExpenses = (data || []).filter(t => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);

      const musicNet = (data || [])
        .filter(t => t.business_stream === 'Music')
        .reduce((s, t) => s + t.amount, 0);
      
      const kineNet = (data || [])
        .filter(t => t.business_stream === 'Kinesiology')
        .reduce((s, t) => s + t.amount, 0);

      setTransactionSummary({
        totalTransactions: data?.length || 0,
        totalIncome,
        totalExpenses,
        net: totalIncome - totalExpenses,
        recentTransactions: (data || []).slice(0, 5),
        allTransactions: data || [],
        musicNet,
        kineNet
      });
    } catch (error: unknown) {
      console.error("Error fetching transactions:", error);
      setLoadError(true);
      showError(error instanceof Error ? error.message : 'Failed to load transactions');
    }
  }, [selectedYear]);

  const fetchBusinessStats = useCallback(async () => {
    try {
      const { data: clients } = await supabase.from('clients').select('*');
      
      let invoicesQuery = supabase
        .from('invoices')
        .select('*')
        .order('invoice_date', { ascending: false });

      if (selectedYear !== 'All') {
        invoicesQuery = invoicesQuery.gte('invoice_date', `${selectedYear}-01-01`).lte('invoice_date', `${selectedYear}-12-31`);
      }

      const { data: invoices } = await invoicesQuery;
      
      setAllInvoices(invoices || []);

      const outstanding = (invoices || [])
        .filter(inv => inv.status !== 'Paid' && inv.status !== 'Cancelled')
        .reduce((s, inv) => s + (inv.total_amount || 0), 0);

      let txnsQuery = supabase
        .from('finance_transactions')
        .select('is_work, notes, category_1, amount, transaction_date')
        .neq('category_1', 'Account');

      if (selectedYear !== 'All') {
        txnsQuery = txnsQuery.gte('transaction_date', `${selectedYear}-01-01`).lte('transaction_date', `${selectedYear}-12-31`);
      }
      const { data: txns } = await txnsQuery;
      
      const workTxns = txns?.filter(t => t.is_work) || [];
      const withNotes = workTxns.filter(t => t.notes).length;
      const withCategory = workTxns.filter(t => t.category_1).length;
      const readiness = workTxns.length > 0 
        ? Math.round(((withNotes / workTxns.length) * 50) + ((withCategory / workTxns.length) * 50))
        : 0;

      const threeMonthsAgo = subMonths(new Date(), 3);
      const recentExpenses = txns?.filter(t => t.amount < 0 && new Date(t.transaction_date) >= threeMonthsAgo) || [];
      const burnRate = recentExpenses.reduce((s, t) => s + Math.abs(t.amount), 0) / 3;

      const { data: latestSavings } = await supabase
        .from('finance_entries')
        .select('amount')
        .eq('account', 'Savings')
        .order('date', { ascending: false })
        .limit(1)
        .single();
      
      const runway = burnRate > 0 ? (latestSavings?.amount || 0) / burnRate : 0;

      setBusinessStats({
        totalClients: clients?.length || 0,
        outstandingAmount: outstanding,
        recentInvoices: (invoices || []).slice(0, 3),
        taxReadiness: readiness,
        burnRate,
        runway
      });
    } catch (error) {
      console.error("Error fetching business stats:", error);
      setLoadError(true);
      showError(error instanceof Error ? error.message : 'Failed to load business stats');
    }
  }, [selectedYear]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      await Promise.all([
        fetchTransactionSummary(),
        fetchBusinessStats()
      ]);
    } finally {
      setLoading(false);
    }
  }, [fetchTransactionSummary, fetchBusinessStats]);

  useEffect(() => {
    if (session) {
      fetchData();
    }
  }, [session, selectedYear, fetchData]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return { text: 'Good Morning', icon: Coffee, color: 'text-warning' };
    if (hour < 18) return { text: 'Good Afternoon', icon: Sun, color: 'text-warning' };
    return { text: 'Good Evening', icon: Moon, color: 'text-ai' };
  };

  const greeting = getGreeting();

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-8">
        {/* Am I okay? — first thing on the landing route, renders from cache instantly */}
        <AmIOkayPanel />
        <PageLoading label="Loading Dashboard" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-8">
      {/* Am I okay? — first thing on the landing route */}
      <AmIOkayPanel />

      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <greeting.icon className={cn("w-5 h-5", greeting.color)} />
            <span className="text-xs font-semibold text-muted-foreground">{greeting.text}</span>
          </div>
          <h1 className="text-4xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground text-lg">Your business intelligence at a glance.</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="bg-profit-bg text-profit border-profit-border px-3 py-1 rounded-full font-bold gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-profit animate-pulse" />
            LIVE DATA SYNC
          </Badge>
        </div>
      </header>

      {loadError && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-danger-border bg-danger-bg px-5 py-4 animate-fade-in">
          <p className="text-sm font-semibold text-danger flex-1">
            Some dashboard data could not be loaded. Your other data is unaffected.
          </p>
          <Button variant="outline" size="sm" onClick={fetchData} className="rounded-xl font-bold shrink-0">
            Retry
          </Button>
        </div>
      )}

      {/* Proactive Smart Alerts */}
      {transactionSummary && businessStats && (
        <SmartAlerts
          transactions={transactionSummary.allTransactions}
          invoices={allInvoices}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Main Column */}
        <div className="lg:col-span-2 space-y-8">
          {/* Business Health Hero */}
          {businessStats && (
            <Card className="border-0 shadow-2xl bg-gradient-to-br from-primary via-primary/80 to-ai text-primary-foreground overflow-hidden relative group animate-slide-up">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.15),transparent_50%)]" />
              <CardContent className="p-8 relative">
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wide opacity-70">Business Health</p>
                    <p className="text-5xl font-black tracking-tighter">
                      <AnimatedNumber
                        value={businessStats.outstandingAmount}
                        formatter={(val) => formatCurrency(val)}
                      />
                    </p>
                    <p className="text-sm font-medium opacity-80">Outstanding Receivables ({selectedYear})</p>
                  </div>
                  <div className="p-4 bg-primary-foreground/20 rounded-2xl backdrop-blur-md group-hover:scale-110 transition-transform duration-500">
                    <Briefcase className="w-10 h-10" />
                  </div>
                </div>

                <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">
                        <span className="opacity-70">Tax Readiness</span>
                        <span>{businessStats.taxReadiness}%</span>
                      </div>
                      <Progress value={businessStats.taxReadiness} className="h-2 bg-primary-foreground/20 [&>div]:bg-primary-foreground" />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-3 rounded-xl bg-primary-foreground/10 backdrop-blur-sm border border-primary-foreground/10">
                        <p className="text-[10px] font-semibold uppercase opacity-60 mb-1">Burn Rate</p>
                        <p className="text-lg font-bold">
                          {formatCurrency(businessStats.burnRate)}
                          <span className="text-[10px] font-medium opacity-60">/mo</span>
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-primary-foreground/10 backdrop-blur-sm border border-primary-foreground/10">
                        <p className="text-[10px] font-semibold uppercase opacity-60 mb-1">Runway</p>
                        <p className="text-lg font-bold">
                          {businessStats.runway.toFixed(1)}
                          <span className="text-[10px] font-medium opacity-60"> months</span>
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-3 justify-end">
                    <Button variant="secondary" asChild className="rounded-xl font-bold px-6 h-12 shadow-xl">
                      <Link to="/contacts?view=invoices">Invoices</Link>
                    </Button>
                    <Button variant="outline" asChild className="rounded-xl bg-primary-foreground/10 border-primary-foreground/20 hover:bg-primary-foreground/20 text-primary-foreground font-bold px-6 h-12">
                      <Link to="/contacts">Clients</Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Business Streams Summary */}
          {transactionSummary && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-slide-up stagger-1">
              <Card className="border-0 shadow-sm overflow-hidden group">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="p-2.5 rounded-xl bg-ai-bg text-ai">
                      <Music className="w-6 h-6" />
                    </div>
                    <Badge variant="outline" className="bg-ai-bg text-ai border-ai-border font-bold">Music Stream</Badge>
                  </div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">Net Professional Income</p>
                  <p className="text-3xl font-bold text-ai">{formatCurrency(transactionSummary.musicNet)}</p>
                  <div className="mt-4 pt-4 border-t flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">Averagable Income</span>
                    <Button variant="ghost" size="sm" asChild className="h-8 text-ai hover:text-ai hover:bg-ai-bg font-bold gap-1">
                      <Link to="/tax">
                        Tax Averaging <ChevronRight className="w-3 h-3" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-0 shadow-sm overflow-hidden group">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="p-2.5 rounded-xl bg-profit-bg text-profit">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <Badge variant="outline" className="bg-profit-bg text-profit border-profit-border font-bold">Kinesiology</Badge>
                  </div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">Net Business Income</p>
                  <p className="text-3xl font-bold text-profit">{formatCurrency(transactionSummary.kineNet)}</p>
                  <div className="mt-4 pt-4 border-t flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">New Business Stream</span>
                    <Button variant="ghost" size="sm" asChild className="h-8 text-profit hover:text-profit hover:bg-profit-bg font-bold gap-1">
                      <Link to="/tax">
                        View Details <ChevronRight className="w-3 h-3" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Transaction Pulse */}
          {transactionSummary && (
            <Card className="border-0 shadow-sm bg-card overflow-hidden animate-slide-up stagger-1">
              <CardHeader className="pb-4 border-b bg-muted/20">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                      <CreditCard className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-bold text-xl tracking-tight">Transaction Pulse</h3>
                      <p className="text-xs text-muted-foreground">Activity for {selectedYear}</p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" asChild className="rounded-xl font-bold">
                    <Link to="/finance">View Full History</Link>
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-8 space-y-10">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="p-6 rounded-2xl bg-profit-bg border border-profit-border group hover:shadow-lg transition-all">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="p-1.5 rounded-lg bg-profit text-profit-foreground"><ArrowUpRight className="w-4 h-4" /></div>
                      <span className="text-xs text-profit font-semibold">Income</span>
                    </div>
                    <p className="text-3xl font-bold text-profit">
                      {formatCurrency(transactionSummary.totalIncome)}
                    </p>
                  </div>
                  <div className="p-6 rounded-2xl bg-danger-bg border border-danger-border group hover:shadow-lg transition-all">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="p-1.5 rounded-lg bg-danger text-danger-foreground"><ArrowDownRight className="w-4 h-4" /></div>
                      <span className="text-xs text-danger font-semibold">Expenses</span>
                    </div>
                    <p className="text-3xl font-bold text-danger">
                      {formatCurrency(-transactionSummary.totalExpenses)}
                    </p>
                  </div>
                  <div className={cn(
                    "p-6 rounded-2xl border group hover:shadow-lg transition-all",
                    transactionSummary.net >= 0 
                      ? "bg-info-bg border-info-border" 
                      : "bg-warning-bg border-warning-border"
                  )}>
                    <div className="flex items-center gap-2 mb-2">
                      <div className={cn(
                        "p-1.5 rounded-lg",
                        transactionSummary.net >= 0 ? "bg-info text-info-foreground" : "bg-warning text-warning-foreground"
                      )}><TrendingUp className="w-4 h-4" /></div>
                      <span className={cn(
                        "text-xs font-semibold",
                        transactionSummary.net >= 0 ? "text-info" : "text-warning"
                      )}>Net Position</span>
                    </div>
                    <p className={cn(
                      "text-3xl font-bold",
                      transactionSummary.net >= 0 ? "text-info" : "text-warning"
                    )}>
                      {formatCurrency(transactionSummary.net)}
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-muted-foreground">Recent Activity</p>
                    <div className="h-[1px] flex-1 bg-muted mx-4" />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {transactionSummary.recentTransactions.map((t) => (
                      <Link key={t.id} to="/finance" className="flex items-center justify-between py-4 px-5 rounded-xl bg-background border hover:border-primary/30 hover:shadow-md transition-all group">
                        <div className="flex items-center gap-4 min-w-0">
                          <div className={cn(
                            "w-3 h-3 rounded-full shrink-0 shadow-sm",
                            t.amount > 0 ? "bg-profit" : "bg-danger"
                          )} />
                          <div className="min-w-0">
                            <p className="text-sm font-bold truncate group-hover:text-primary transition-colors">{t.description}</p>
                            <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-tighter">{t.category_1}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className={cn(
                            "text-base font-bold tabular-nums",
                            t.amount > 0 ? "text-profit" : "text-danger"
                          )}>
                            {formatCurrency(t.amount)}
                          </span>
                          <p className="text-[9px] text-muted-foreground font-bold">{format(new Date(t.transaction_date), 'dd MMM')}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Sidebar Column */}
        <div className="space-y-8">
          {/* Project ROI Reminder */}
          <Card className="border-0 shadow-lg bg-profit text-profit-foreground overflow-hidden relative group animate-slide-up">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.15),transparent_50%)]" />
            <CardContent className="p-6 relative space-y-4">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-profit-foreground/20 rounded-xl">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <span className="text-xs font-semibold uppercase tracking-wide opacity-80">Profitability</span>
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold">Project ROI Engine</h3>
                <p className="text-sm font-medium opacity-80 leading-relaxed">
                  See your real hourly rate per project. Identify your most profitable work.
                </p>
              </div>
              <Button variant="secondary" asChild className="w-full rounded-xl font-bold gap-2 shadow-lg group-hover:scale-[1.02] transition-transform">
                <Link to="/performance?view=roi">
                  Analyze ROI <ChevronRight className="w-4 h-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          {/* Weekly Routine Reminder */}
          <Card className="border-0 shadow-lg bg-warning text-warning-foreground overflow-hidden relative group animate-slide-up">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.15),transparent_50%)]" />
            <CardContent className="p-6 relative space-y-4">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-warning-foreground/20 rounded-xl">
                  <CalendarCheck className="w-5 h-5" />
                </div>
                <span className="text-xs font-semibold uppercase tracking-wide opacity-80">Weekly Routine</span>
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold">{snapshotWeekdayName} Snapshot</h3>
                <p className="text-sm font-medium opacity-80 leading-relaxed">
                  Wrap up the week: log your savings and debt snapshot to keep your progress chart accurate.
                </p>
              </div>
              <Button variant="secondary" asChild className="w-full rounded-xl font-bold gap-2 shadow-lg group-hover:scale-[1.02] transition-transform">
                <Link to="/finance?view=weekly">
                  Start Routine <ChevronRight className="w-4 h-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          {/* AI Forecast */}
          {transactionSummary && (
            <Suspense fallback={<div className="h-48 rounded-2xl bg-muted animate-pulse" aria-label="Loading forecast" />}>
              <CashFlowForecast transactions={transactionSummary.allTransactions} />
            </Suspense>
          )}

          {/* Quick Actions */}
          <Card className="border-0 shadow-sm bg-card overflow-hidden animate-slide-up stagger-2">
            <CardHeader className="pb-3 border-b bg-muted/30">
              <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Quick Navigation</CardTitle>
            </CardHeader>
            <CardContent className="p-2 grid grid-cols-1 gap-1">
              <Button variant="ghost" asChild className="justify-start h-14 rounded-xl gap-4 group hover:bg-primary/5">
                <Link to="/insights?tab=time">
                  <div className="p-2 rounded-lg bg-primary/10 text-primary group-hover:scale-110 transition-transform">
                    <CalendarRange className="w-5 h-5" />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-bold">Time Glance</p>
                    <p className="text-[10px] text-muted-foreground">Day, Week, Month views</p>
                  </div>
                </Link>
              </Button>
              <Button variant="ghost" asChild className="justify-start h-14 rounded-xl gap-4 group hover:bg-primary/5">
                <Link to="/insights">
                  <div className="p-2 rounded-lg bg-ai-bg text-ai group-hover:scale-110 transition-transform">
                    <Brain className="w-5 h-5" />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-bold">AI Insights</p>
                    <p className="text-[10px] text-muted-foreground">Smart financial analysis</p>
                  </div>
                </Link>
              </Button>
              <Button variant="ghost" asChild className="justify-start h-14 rounded-xl gap-4 group hover:bg-primary/5">
                <Link to="/finance">
                  <div className="p-2 rounded-lg bg-profit-bg text-profit group-hover:scale-110 transition-transform">
                    <ListFilter className="w-5 h-5" />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-bold">History</p>
                    <p className="text-[10px] text-muted-foreground">Manage all transactions</p>
                  </div>
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

    </div>
  );
};

export default Index;