"use client";

import {
  createColumnHelper,
  createSortedRowModel,
  metaHelper,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

/** Per-column styling. `align: "right"` right-aligns header and cells; `rowHeader` renders the cell as `<th scope="row">`. */
export type DataTableColumnMeta = { className?: string; headClassName?: string; align?: "right"; rowHeader?: boolean };

/**
 * The one table setup for every signed-in page (admin, owners, LGU). Only sorting is registered: lists come from
 * Convex, which owns filtering, search and paging on the server, so the table never re-filters or slices rows.
 */
export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text, datetime: sortFn_datetime, basic: sortFn_basic },
  columnMeta: metaHelper<DataTableColumnMeta>(),
});

export type DataTableFeatures = typeof dataTableFeatures;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a column list mixes value types, as in TanStack's own helper.
export type DataColumn<Row extends RowData> = ColumnDef<DataTableFeatures, Row, any>;

/** Column helper bound to the shared features: `const col = dataColumns<Row>()` at module scope. */
export const dataColumns = <Row extends RowData>() => createColumnHelper<DataTableFeatures, Row>();

export const dataTableHead = "bg-slate-50 text-left text-xs font-semibold text-muted";
export const dataTableBody = "divide-y divide-line [&_td]:align-middle";
/** Owner consoles (resort, restaurant): small caps headers and roomy cells. */
export const ownerTableHead = "border-b border-line text-xs font-semibold text-muted";
export const ownerTable = "w-full [&_td]:px-3 [&_td]:py-4 [&_th]:px-3 [&_th]:py-3";

/**
 * On a phone each row becomes a block with its column names, so nothing (above all the buttons in the last column) is
 * hidden behind a sideways scroll. Add it to `className`.
 */
export const stackOnPhone = "max-sm:block max-sm:[&_thead]:hidden max-sm:[&_tbody]:block max-sm:[&_tr]:block max-sm:[&_tr]:py-3 max-sm:[&_td]:block max-sm:[&_td]:px-0 max-sm:[&_td]:py-1 max-sm:[&_td]:whitespace-normal max-sm:[&_td[data-label]]:before:mr-2 max-sm:[&_td[data-label]]:before:text-xs max-sm:[&_td[data-label]]:before:text-muted max-sm:[&_td[data-label]]:before:content-[attr(data-label)]";

const NO_ROWS: never[] = [];

/**
 * Calls a column's cell or header function instead of rendering it as a component. As a component it is a new type each
 * time `columns` is rebuilt (a memo that depends on what is typed), so React would replace the cell and an input in it
 * would lose the focus after every key.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the context type differs between cells and headers.
const draw = (template: any, context: unknown): ReactNode => (typeof template === "function" ? template(context) : template);

export type DataTableProps<Row extends RowData> = {
  /** Names the scrollable region for screen readers. */
  label: string;
  /** Rows as they come from the server; undefined while loading. Keep the array stable between renders. */
  data: Row[] | undefined;
  /** Define at module scope (or memoize) so the row model is not rebuilt each render. */
  columns: DataColumn<Row>[];
  getRowId: (row: Row, index: number) => string;
  /** Shown in one full-width row when there is nothing to show. */
  empty: ReactNode;
  loadingText?: ReactNode;
  /**
   * True when `data` is the whole list. Sorting a half-loaded page would mislead, so headers only sort when every
   * row is in (a list that loads more pages passes `status === "Exhausted"`).
   */
  complete?: boolean;
  initialSorting?: SortingState;
  /**
   * Server-owned sorting: pass the current `sorting` with `onSortingChange` and the table only reports clicks; the
   * caller puts the order into its query, and `data` must arrive already sorted.
   */
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;
  className?: string;
  headClassName?: string;
  bodyClassName?: string;
  rowClassName?: (row: Row) => string | undefined;
  /** DOM id per row, for links that jump to a row (`#booking-…`). */
  rowDomId?: (row: Row) => string;
  footer?: ReactNode;
};

/** Headless TanStack Table v9 rendered as a semantic, horizontally scrollable table. */
export function DataTable<Row extends RowData>({
  label, data, columns, getRowId, empty, loadingText = "Loading…", complete = true, initialSorting, sorting, onSortingChange,
  className, headClassName = dataTableHead, bodyClassName = dataTableBody, rowClassName, rowDomId, footer,
}: DataTableProps<Row>) {
  const rows = data ?? (NO_ROWS as Row[]);
  const table = useTable(
    {
      features: dataTableFeatures,
      columns,
      data: rows,
      getRowId,
      enableSorting: complete,
      enableSortingRemoval: true,
      initialState: { sorting: initialSorting ?? [] },
      ...(sorting && onSortingChange ? {
        manualSorting: true,
        enableMultiSort: false,
        state: { sorting },
        onSortingChange: (next: SortingState | ((old: SortingState) => SortingState)) => onSortingChange(typeof next === "function" ? next(sorting) : next),
      } : {}),
    },
    (state) => ({ sorting: state.sorting }),
  );
  const visible = table.getRowModel().rows;
  const width = table.getAllLeafColumns().length;

  // `relative`: screen-reader-only text in a cell is positioned, and would otherwise widen the page on a phone.
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto focus-visible:outline-primary">
      <table data-slot="table" className={cn("w-full caption-bottom text-left text-sm", className)}>
        <TableHeader className={headClassName}>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const meta = header.column.columnDef.meta;
                const sorted = header.column.getIsSorted();
                const canSort = header.column.getCanSort();
                const right = meta?.align === "right";
                return (
                  <TableHead key={header.id} scope="col" colSpan={header.colSpan}
                    aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : canSort ? "none" : undefined}
                    className={cn(right && "text-right", meta?.headClassName)}>
                    {header.isPlaceholder ? null : canSort ? (
                      <button type="button" onClick={header.column.getToggleSortingHandler()}
                        className={cn("inline-flex items-center gap-1 rounded hover:text-ink focus-visible:outline-2 focus-visible:outline-primary", right && "flex-row-reverse")}>
                        {draw(header.column.columnDef.header, header.getContext())}
                        {sorted === "asc" ? <ArrowUp aria-hidden size={12} /> : sorted === "desc" ? <ArrowDown aria-hidden size={12} /> : <ChevronsUpDown aria-hidden size={12} className="opacity-40" />}
                      </button>
                    ) : draw(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody className={bodyClassName}>
          {visible.map((row) => (
            <TableRow key={row.id} id={rowDomId?.(row.original)} className={cn("hover:bg-slate-50", rowClassName?.(row.original))}>
              {row.getAllCells().map((cell, column) => {
                const meta = cell.column.columnDef.meta;
                const className = cn(meta?.align === "right" && "text-right", meta?.className);
                return meta?.rowHeader ? (
                  <TableHead key={cell.id} scope="row" className={cn("text-left", className)}>{draw(cell.column.columnDef.cell, cell.getContext())}</TableHead>
                ) : (
                  <TableCell key={cell.id} className={className} data-label={typeof cell.column.columnDef.header === "string" && cell.column.id !== "action" && column > 0 ? cell.column.columnDef.header : undefined}>{draw(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                );
              })}
            </TableRow>
          ))}
          {!visible.length ? (
            <TableRow><TableCell colSpan={width} className="whitespace-normal text-muted">{data === undefined ? loadingText : empty}</TableCell></TableRow>
          ) : null}
        </TableBody>
        {footer}
      </table>
    </div>
  );
}
