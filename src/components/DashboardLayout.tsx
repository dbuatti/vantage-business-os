"use client";

import React from 'react';
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import AppSidebar from './AppSidebar';
import CommandPalette from './CommandPalette';
import ThemeToggle from './ThemeToggle';
import { Button } from './ui/button';
import { Search, Plus, Calendar } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSettings } from './SettingsProvider';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface DashboardLayoutProps {
  children: React.ReactNode;
}

const DashboardLayout = ({ children }: DashboardLayoutProps) => {
  const navigate = useNavigate();
  const { selectedYear, setSelectedYear, availableYears } = useSettings();

  const openCommandPalette = () => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })
    );
  };

  return (
    <SidebarProvider>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <main className="flex-1 flex flex-col min-w-0">
          <header className="h-14 border-b flex items-center justify-between px-4 sm:px-6 sticky top-0 bg-background/80 backdrop-blur-md z-30">
            <div className="flex items-center gap-4">
              <SidebarTrigger />
              <div className="h-4 w-[1px] bg-border hidden sm:block" />
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground sm:hidden rounded-lg"
                onClick={openCommandPalette}
                aria-label="Search (Command K)"
              >
                <Search className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hidden sm:flex items-center gap-2 rounded-lg px-3"
                onClick={openCommandPalette}
                aria-label="Search (Command K)"
              >
                <Search className="w-4 h-4" />
                <span className="text-xs">Search...</span>
                <kbd className="pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground opacity-100">
                  <span className="text-xs">⌘</span>K
                </kbd>
              </Button>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger aria-label="Financial year" className="w-[100px] h-9 rounded-xl bg-muted/50 border-0 font-bold text-xs">
                    <Calendar className="w-3 h-3 mr-2 text-primary" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableYears.map(year => (
                      <SelectItem key={year} value={year} className="text-xs font-bold">{year}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="h-4 w-[1px] bg-border" />
              <Button 
                size="sm" 
                className="rounded-xl h-9 gap-2 px-4 font-bold shadow-lg shadow-primary/20"
                onClick={() => navigate('/finance?new=1')}
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Add Transaction</span>
              </Button>
              <div className="h-4 w-[1px] bg-border" />
              <ThemeToggle />
            </div>
          </header>
          <div id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto outline-none">
            {children}
          </div>
        </main>
        <CommandPalette />
      </div>
    </SidebarProvider>
  );
};

export default DashboardLayout;