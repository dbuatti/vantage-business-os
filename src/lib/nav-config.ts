import {
  LayoutDashboard,
  ListFilter,
  Settings,
  Users,
  Brain,
  Table as TableIcon,
  TrendingUp,
  Calculator,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface NavItem {
  title: string;
  icon: LucideIcon;
  url: string;
  description?: string;
  children?: NavItem[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        title: "Dashboard",
        icon: LayoutDashboard,
        url: "/",
        description: "Am I okay?, business health, alerts and recent activity",
      },
    ],
  },
  {
    label: "Money",
    items: [
      {
        title: "Ledger",
        icon: ListFilter,
        url: "/finance",
        description: "Transactions, subscriptions, budgets, weekly routine and categories",
        children: [
          { title: "Transactions", icon: ListFilter, url: "/finance", description: "Import, review and organise every transaction" },
          { title: "Subscriptions", icon: ListFilter, url: "/finance?view=subscriptions", description: "Audit recurring subscriptions and memberships" },
          { title: "Budgets & Savings", icon: ListFilter, url: "/finance?view=budgets", description: "Plan budgets and track savings goals" },
          { title: "Weekly Routine", icon: ListFilter, url: "/finance?view=weekly", description: "Log your weekly savings and debt snapshot" },
          { title: "Categories", icon: ListFilter, url: "/finance?view=categories", description: "Organise categories into groups" },
        ],
      },
      {
        title: "Master Tracker",
        icon: TableIcon,
        url: "/master-tracker",
        description: "Category matrix, graphs and spend coaching by period",
      },
      {
        title: "Tax Center",
        icon: Calculator,
        url: "/tax",
        description: "Tax averaging, accountant report, portal and Excel export",
        children: [
          { title: "Tax Averaging", icon: Calculator, url: "/tax", description: "Business streams and ATO special professional averaging" },
          { title: "Accountant Report", icon: Calculator, url: "/tax?view=report", description: "Prepare your tax information" },
          { title: "Accountant Portal", icon: Calculator, url: "/tax?view=portal", description: "A read-only tax report to share with your accountant" },
          { title: "Export", icon: Calculator, url: "/tax?view=export", description: "Generate an Excel workbook for your accountant" },
        ],
      },
    ],
  },
  {
    label: "Clients & Work",
    items: [
      {
        title: "Contacts",
        icon: Users,
        url: "/contacts",
        description: "Clients, invoices, catalog and support tickets",
        children: [
          { title: "Clients", icon: Users, url: "/contacts", description: "Client list and profiles" },
          { title: "Catalog", icon: Users, url: "/contacts?view=catalog", description: "Products and services" },
        ],
      },
      {
        title: "Performance",
        icon: TrendingUp,
        url: "/performance",
        description: "Time investment, client efficiency and project ROI",
        children: [
          { title: "Overview", icon: TrendingUp, url: "/performance", description: "Time investment and client efficiency" },
          { title: "Project ROI", icon: TrendingUp, url: "/performance?view=roi", description: "Real hourly rate and profit per project" },
        ],
      },
    ],
  },
  {
    label: "Analysis",
    items: [
      {
        title: "Insights",
        icon: Brain,
        url: "/insights",
        description: "AI insights, expense story and time glance",
        children: [
          { title: "AI Insights", icon: Brain, url: "/insights", description: "Smart financial analysis" },
          { title: "Expense Story", icon: Brain, url: "/insights?tab=narrative", description: "Your spending story, week by week" },
          { title: "Time Glance", icon: Brain, url: "/insights?tab=time", description: "Day, week, month and year views" },
        ],
      },
    ],
  },
];

export const footerNav: NavItem[] = [
  { title: "Settings", icon: Settings, url: "/settings", description: "Company profile, appearance and accountant sharing" },
];

export const brandNav = { title: "Vantage", subtitle: "Intelligent OS", icon: Sparkles };

export const isNavActive = (
  url: string,
  pathname: string,
  search?: string
): boolean => {
  const cleanUrl = url.split("?")[0];
  if (cleanUrl === "/") return pathname === "/";
  if (url.includes("?")) {
    return pathname === cleanUrl && search === `?${url.split("?")[1]}`;
  }
  return pathname === cleanUrl || pathname.startsWith(`${cleanUrl}/`);
};
