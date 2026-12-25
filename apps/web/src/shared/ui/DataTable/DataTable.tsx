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
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className={getCellClasses(cell.column.columnDef.meta?.align)}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
