import { useTable } from "@tanstack/react-table";
import { cn } from "../../../lib/cn";
import { dataTableFeatures } from "../features";
import styles from "../styles.module.css";
import type { DataTableProps } from "../types";

type Align = "left" | "right" | "center";

export function useDataTable<TData extends object>({
  columns,
  data,
  getRowId,
  emptyMessage = "No data",
  className,
}: DataTableProps<TData>) {
  const table = useTable({
    features: dataTableFeatures,
    columns,
    data,
    getRowId,
    initialState: {
      sorting: [],
    },
  });

  const rows = table.getRowModel().rows;

  return {
    table,
    rows,
    isEmpty: rows.length === 0,
    emptyMessage,
    rootClasses: cn(styles.root, className),
    getAlignClass: (align: Align | undefined) =>
      align === "right" ? styles.right : align === "center" ? styles.center : styles.left,
    getHeaderClasses: (align: Align | undefined, canSort: boolean) =>
      cn(styles.headerCell, styles[align ?? "left"], canSort && styles.sortable),
    getCellClasses: (align: Align | undefined) => cn(styles.cell, styles[align ?? "left"]),
    getSortIndicator: (sorted: false | "asc" | "desc") =>
      sorted === "asc" ? " ↑" : sorted === "desc" ? " ↓" : "",
  };
}
