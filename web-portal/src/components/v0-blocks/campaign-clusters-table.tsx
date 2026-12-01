"use client";

import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowUpDown, FileSearch, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { MuleCluster, ScamTrap, SeverityLevel } from "@/lib/sse-types";

interface CampaignClustersTableProps {
  clusters: MuleCluster[];
  onSelectMuleNode: (nodeId: string) => void;
}

const TRAP_LABELS: Record<ScamTrap, string> = {
  TRAP_1_ADVANCE_FEE: "Bẫy 1 · Phí ứng trước",
  TRAP_2_SHARK_APK: "Bẫy 2 · APK tín dụng đen",
  TRAP_3_LOAN_RECALL: "Bẫy 3 · Gọi điện đòi hoàn tiền",
};

function severityBadgeClass(level: SeverityLevel): string {
  switch (level) {
    case "CRITICAL_WAVE":
      return "bg-red-600 text-white hover:bg-red-600";
    case "ELEVATED":
      return "bg-orange-600 text-white hover:bg-orange-600";
    default:
      return "bg-amber-600 text-white hover:bg-amber-600";
  }
}

export function CampaignClustersTable({
  clusters,
  onSelectMuleNode,
}: CampaignClustersTableProps) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | SeverityLevel>("ALL");

  const filteredData = useMemo(() => {
    if (severityFilter === "ALL") return clusters;
    return clusters.filter((c) => c.severity_level === severityFilter);
  }, [clusters, severityFilter]);

  const columns = useMemo<ColumnDef<MuleCluster>[]>(
    () => [
      {
        accessorKey: "campaign_label",
        header: "Chiến dịch & Thương hiệu bị mạo danh",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1 max-w-md whitespace-normal">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-100">
                  {item.campaign_label}
                </span>
                {item.is_simulated_seed && (
                  <Badge className="bg-amber-950 text-amber-300 border border-amber-700 text-[11px]">
                    [Dữ liệu Mô phỏng Thực tiễn]
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Đơn vị bị nhái: <strong className="text-slate-200">{item.impersonated_lender ?? "Chưa xác định"}</strong> · {TRAP_LABELS[item.dominant_scam_trap]}
              </p>
            </div>
          );
        },
      },
      {
        accessorKey: "severity_level",
        header: ({ column }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            className="-ml-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            Mức độ
            <ArrowUpDown className="ml-1 size-3.5" aria-hidden="true" />
          </Button>
        ),
        cell: ({ row }) => (
          <Badge className={severityBadgeClass(row.original.severity_level)}>
            {row.original.severity_level}
          </Badge>
        ),
      },
      {
        id: "nodes_count",
        header: "Tài khoản mồi (Pre-SIMO)",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1.5 max-w-xs whitespace-normal">
            {row.original.nodes.map((n) => (
              <Button
                key={n.node_id}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => onSelectMuleNode(n.node_id)}
                className="border-slate-700 bg-slate-900 font-mono text-xs text-sky-300 hover:bg-slate-800 hover:text-sky-200"
              >
                <FileSearch className="mr-1 size-3" aria-hidden="true" />
                {n.masked_account_display} ({n.distinct_device_quorum})
              </Button>
            ))}
          </div>
        ),
      },
      {
        accessorKey: "last_seen_at",
        header: "Cập nhật gần nhất",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-300 tabular-nums">
            {new Date(row.original.last_seen_at).toLocaleString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
              day: "2-digit",
              month: "2-digit",
            })}
          </span>
        ),
      },
    ],
    [onSelectMuleNode]
  );

  const table = useReactTable({
    data: filteredData,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <Input
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Tìm theo thương hiệu, chiến dịch..."
            aria-label="Tìm kiếm cụm chiến dịch"
            className="h-10 border-slate-700 bg-slate-900 pl-9 text-sm text-slate-100 placeholder:text-slate-400"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["ALL", "CRITICAL_WAVE", "ELEVATED", "WATCH"] as const).map((lvl) => (
            <Button
              key={lvl}
              type="button"
              size="sm"
              variant={severityFilter === lvl ? "default" : "outline"}
              onClick={() => setSeverityFilter(lvl)}
              className={
                severityFilter === lvl
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white"
              }
            >
              {lvl === "ALL" ? "Tất cả" : lvl}
            </Button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
        <Table>
          <TableHeader className="bg-slate-900">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="border-slate-800 hover:bg-transparent">
                {hg.headers.map((header) => (
                  <TableHead key={header.id} className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow className="border-slate-800">
                <TableCell colSpan={columns.length} className="h-24 text-center text-slate-400">
                  Không tìm thấy chiến dịch phù hợp bộ lọc.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="border-slate-800 hover:bg-slate-800/60"
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="py-3 text-slate-200">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
