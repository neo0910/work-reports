import { flexRender } from "@tanstack/react-table";
import { useDataTable } from "./logic/useDataTable";
import styles from "./styles.module.css";
import type { DataTableProps } from "./types";

export function DataTable<TData extends object>(props: DataTableProps<TData>) {
  const {
    table,
    isEmpty,
    emptyMessage,
    rootClasses,
    getHeaderClasses,
    getCellClasses,
    getSortIndicator,
  } = useDataTable(props);

  return (
    <div className={rootClasses}>
      <table className={styles.table}>
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const align = header.column.columnDef.meta?.align;
                const canSort = header.column.getCanSort();
                return (
                  <th
                    key={header.id}
                    className={getHeaderClasses(align, canSort)}
                    onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                    {canSort && getSortIndicator(header.column.getIsSorted())}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {isEmpty ? (
            <tr>
              <td className={styles.empty} colSpan={table.getAllColumns().length}>
                {emptyMessage}
              </td>
            </tr>
          ) : (
            table.getRowModel().rows.map((row) => (
              <tr key={row.id} className={styles.row}>
                {row.getAllCells().map((cell) => {
                  const meta = cell.column.columnDef.meta;
                  const header = cell.column.columnDef.header;
                  const label = meta?.label ?? (typeof header === "string" ? header : "");
                  return (
                    <td
                      key={cell.id}
                      className={getCellClasses(meta?.align)}
                      data-label={label || undefined}
                      data-mobile={meta?.mobile}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
