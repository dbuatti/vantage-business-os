# Vantage — Intelligent Business OS

Personal business OS for Daniele Buatti's music and kinesiology streams:
ledger, budgets, clients/invoices/tickets, tax averaging & reporting,
cash-flow runway ("Am I okay?"), and AI insights. React + Vite + Supabase,
deployed on Vercel.

## Develop

```bash
pnpm install        # or npm install
cp .env.example .env   # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
pnpm dev               # http://localhost:8080
```

## Verify (run before pushing)

```bash
pnpm check     # typecheck (tsc) + eslint + vitest
pnpm build     # typecheck, then production build
```

`pnpm build` type-checks first, so a type regression fails the build rather
than shipping silently.

## Information architecture

Routes live in `src/App.tsx`; navigation groups are declared once in
`src/lib/nav-config.ts` (sidebar and ⌘K palette both render from it).

| Group | Hub | Sub-views (URL param) |
| --- | --- | --- |
| Overview | Dashboard `/` | Am I okay? panel, health, alerts, recent activity |
| Money | Ledger `/finance` | `?view=subscriptions`, `?view=budgets`, `?view=weekly`, `?view=categories` |
| Money | Master Tracker `/master-tracker` | Matrix, graphs, AI coach |
| Money | Tax Center `/tax` | `?view=report`, `?view=portal`, `?view=export` |
| Clients & Work | Contacts `/contacts` | `?view=catalog`, `?client=`, `?view=invoices&invoice=`, `?view=tickets&ticket=` |
| Clients & Work | Performance `/performance` | `?view=roi` |
| Analysis | Insights `/insights` | `?tab=narrative` (Expense Story), `?tab=time` (Time Glance) |

Retired routes redirect to their hub (see `src/App.tsx`).

## Layout

- `src/pages/` — routed hubs and tab-embedded views (Transactions, WeeklyLog,
  TaxAveraging, ExportCenter, Productivity, ProjectROI, TimeGlance, ExpenseStory)
- `src/components/` — feature components; `src/components/ui/` is shadcn/ui
- `src/lib/nav-config.ts` — nav groups, sub-views, active-state logic
- `src/lib/supabase.ts` — client + shared row types; `src/utils/supabase.ts` — paginated fetch
- `src/types/finance.ts` — `Transaction` and finance entry types
- `supabase/migrations/` — numbered, append-only; `supabase/functions/` — edge functions

## Notes

- Financial year is global state (`SettingsProvider`, header selector) and
  drives most queries; "All" spans every year.
- Amounts are formatted via `src/utils/format.ts` — import it instead of
  writing local `Intl.NumberFormat` currency helpers.
- New nav destinations: add them to `nav-config.ts` only — the sidebar and
  command palette pick them up automatically.
