import { supabase } from '@/lib/supabase';

/**
 * PostgREST derives the `columns` allowlist for a bulk insert from the union of
 * the keys of the rows being sent, and rejects the whole request with a 400 if
 * any of them is not a real column. UI-only flags (e.g. `_isDuplicate`,
 * `_autoWork`, `_autoNotes` produced while parsing an import preview) must
 * therefore be stripped before the payload leaves the client.
 */
export function stripInternalFields<T extends object>(row: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith('_')));
}

interface PaginatedFetchOptions {
  table: string;
  select?: string;
  order?: { column: string; ascending: boolean } | { column: string; ascending: boolean }[];
  yearFilter?: { column: string; year: string };
  eqFilter?: { column: string; value: string };
  pageSize?: number;
}

export async function fetchAllPaginated<T>(options: PaginatedFetchOptions): Promise<T[]> {
  const { table, select = '*', order = { column: 'transaction_date', ascending: false }, yearFilter, eqFilter, pageSize = 1000 } = options;
  let allData: T[] = [];
  let from = 0;
  let hasMore = true;

  while (hasMore) {
    let query = supabase.from(table).select(select);

    const orders = Array.isArray(order) ? order : [order];
    for (const o of orders) {
      query = query.order(o.column, { ascending: o.ascending });
    }

    if (yearFilter && yearFilter.year !== 'All') {
      query = query
        .gte(yearFilter.column, `${yearFilter.year}-01-01`)
        .lte(yearFilter.column, `${yearFilter.year}-12-31`);
    }

    if (eqFilter) {
      query = query.eq(eqFilter.column, eqFilter.value);
    }

    const { data, error } = await query.range(from, from + pageSize - 1);

    if (error) throw error;

    if (data && data.length > 0) {
      allData = [...allData, ...(data as unknown as T[])];
      if (data.length < pageSize) hasMore = false;
      else from += pageSize;
    } else {
      hasMore = false;
    }
  }

  return allData;
}
