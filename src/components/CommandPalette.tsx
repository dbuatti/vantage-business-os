"use client";

import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Moon, Sun, LogOut, ShieldCheck, Plus, Settings as SettingsIcon } from "lucide-react";
import { navGroups, footerNav } from "@/lib/nav-config";
import { supabase } from "@/lib/supabase";

const CommandPalette = () => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
        return;
      }
      // Option+R jumps to "Am I okay?" panel on the dashboard
      if (e.key === "r" && e.altKey && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        navigate("/");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    };

    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [navigate]);

  const runCommand = (command: () => void) => {
    setOpen(false);
    command();
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Type a command or search..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        <CommandGroup heading="Navigation">
          {navGroups.flatMap((group) =>
            group.items.flatMap((item) => [
              <CommandItem key={item.url} value={`${item.title} ${item.description ?? ""}`} onSelect={() => runCommand(() => navigate(item.url))}>
                <item.icon className="mr-2 h-4 w-4" />
                <span>{item.title}</span>
                {item.description && (
                  <span className="ml-auto truncate text-xs text-muted-foreground">{item.description}</span>
                )}
              </CommandItem>,
              ...(item.children ?? [])
                .filter((child) => child.url !== item.url)
                .map((child) => (
                  <CommandItem
                    key={`${item.title}-${child.title}`}
                    value={`${child.title} ${item.title} ${child.description ?? ""}`}
                    onSelect={() => runCommand(() => navigate(child.url))}
                  >
                    <child.icon className="mr-2 ml-4 h-4 w-4 text-muted-foreground" />
                    <span>{child.title}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{item.title}</span>
                  </CommandItem>
                )),
            ])
          )}
          <CommandItem onSelect={() => runCommand(() => { navigate("/"); window.scrollTo({ top: 0, behavior: "smooth" }); })}>
            <ShieldCheck className="mr-2 h-4 w-4" />
            <span>Am I okay?</span>
            <kbd className="ml-auto pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
              ⌥R
            </kbd>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Actions">
          <CommandItem onSelect={() => runCommand(() => navigate("/finance?new=1"))}>
            <Plus className="mr-2 h-4 w-4" />
            <span>Add Transaction</span>
          </CommandItem>
          {footerNav.map((item) => (
            <CommandItem key={item.url} value={`${item.title} ${item.description ?? ""}`} onSelect={() => runCommand(() => navigate(item.url))}>
              <SettingsIcon className="mr-2 h-4 w-4" />
              <span>{item.title}</span>
              {item.description && (
                <span className="ml-auto truncate text-xs text-muted-foreground">{item.description}</span>
              )}
            </CommandItem>
          ))}
          <CommandItem
            onSelect={() => runCommand(() => {
              const root = document.documentElement;
              const nextDark = !root.classList.contains("dark");
              root.classList.toggle("dark", nextDark);
              localStorage.setItem("theme", nextDark ? "dark" : "light");
            })}
          >
            <Sun className="mr-2 h-4 w-4 dark:hidden" />
            <Moon className="mr-2 h-4 w-4 hidden dark:block" />
            <span>Toggle Theme</span>
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => supabase.auth.signOut())}>
            <LogOut className="mr-2 h-4 w-4" />
            <span>Sign Out</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
};

export default CommandPalette;