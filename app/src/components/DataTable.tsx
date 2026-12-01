// Таблица на TanStack Table (MIT) в стилистике shadcn/ui Table: без рамок клеток, тонкие разделители, hover,
// числа вправо и tabular-nums, сортировка по клику на заголовок (стрелки клавиатуры и Enter работают как у кнопки).
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from '@tanstack/react-table';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';

export type Col<T> = ColumnDef<T, unknown> & { meta?: { num?: boolean; cls?: string } };

export function DataTable<T>({ data, columns, label, sortable = true, initialSort, empty = 'Нет данных', rowKey, onRow, active }: { data: T[]; columns: Col<T>[]; label: string; sortable?: boolean; initialSort?: SortingState; empty?: string; rowKey?: (r: T, i: number) => string; onRow?: (r: T) => void; active?: (r: T) => boolean }) {
  const [sorting, setSorting] = useState<SortingState>(initialSort ?? []);
  const reduce = useReducedMotion();
  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    enableSorting: sortable,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: rowKey,
  });
  return (
    <table className="dt" aria-label={label}>
      <thead>
        {table.getHeaderGroups().map((hg) => (
          <tr key={hg.id}>
            {hg.headers.map((h) => {
              const meta = (h.column.columnDef as Col<T>).meta;
              const can = h.column.getCanSort();
              const dir = h.column.getIsSorted();
              const head = flexRender(h.column.columnDef.header, h.getContext());
              return (
                <th key={h.id} className={`${meta?.num ? 'r' : ''} ${meta?.cls ?? ''}`} aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}>
                  {can && head ? (
                    <button type="button" onClick={h.column.getToggleSortingHandler()} className={`focus-ring -mx-1 inline-flex items-center gap-1 rounded px-1 transition-colors hover:text-ink ${dir ? 'text-ink-2' : ''} ${meta?.num ? 'flex-row-reverse' : ''}`}>
                      {head}
                      <span className="inline-grid w-3 place-items-center" aria-hidden>
                        {dir === 'asc' ? <ArrowUp size={12} /> : dir === 'desc' ? <ArrowDown size={12} /> : null}
                      </span>
                    </button>
                  ) : (
                    head
                  )}
                </th>
              );
            })}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((r, i) => (
          <motion.tr key={r.id} layout={reduce ? false : 'position'} {...(onRow ? { tabIndex: 0, onClick: () => onRow(r.original), onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onRow(r.original)), className: `focus-ring cursor-pointer ${active?.(r.original) ? 'bg-surface-2' : ''}`, 'aria-selected': active?.(r.original) ?? false } : {})} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, delay: reduce ? 0 : Math.min(i, 8) * 0.025 }}>
            {r.getVisibleCells().map((c) => {
              const meta = (c.column.columnDef as Col<T>).meta;
              return (
                <td key={c.id} className={`${meta?.num ? 'r' : ''} ${meta?.cls ?? ''}`}>
                  {flexRender(c.column.columnDef.cell, c.getContext())}
                </td>
              );
            })}
          </motion.tr>
        ))}
        {data.length === 0 && (
          <tr>
            <td colSpan={columns.length} className="text-ink-3">
              {empty}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
