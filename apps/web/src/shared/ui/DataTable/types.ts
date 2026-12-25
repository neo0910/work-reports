import type { ColumnDef, ColumnHelper } from "@tanstack/react-table";
import type { dataTableFeatures } from "./features";

export type DataTableFeatures = typeof dataTableFeatures;
export type DataTableColumn<TData extends object> = ColumnDef<DataTableFeatures, TData, any>;
export type DataTableHelper<TData extends object> = ColumnHelper<DataTableFeatures, TData>;

export type DataTableProps<TData extends object> = {
  columns: DataTableColumn<TData>[];
  data: TData[];
  getRowId?: (row: TData, index: number) => string;
  emptyMessage?: string;
  className?: string;
};
