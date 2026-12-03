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
import { ArrowsDownUp, FileMagnifyingGlass, MagnifyingGlass } from "@phosphor-icons/react";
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

/** Nhãn bắt buộc cho dữ liệu mô phỏng (EC-OPS16). */
export const SIMULATED_DATA_LABEL = "[Dữ liệu Mô phỏng Thực tiễn]";

/** Bỏ tiền tố nhãn khỏi tên chiến dịch để nhãn chỉ hiện đúng 1 lần (qua Badge). */
export function stripSimulatedLabel(text: string): string {
  return text.split(SIMULATED_DATA_LABEL).join("").replace(/\s+/g, " ").trim();
}

const TRAP_LABELS: Record<ScamTrap, string> = {
  TRAP_1_ADVANCE_FEE: "Bẫy 1 · Phí ứng trước",
  TRAP_2_SHARK_APK: "Bẫy 2 · APK tín dụng đen",
  TRAP_3_LOAN_RECALL: "Bẫy 3 · Gọi điện đòi hoàn tiền",
};

function severityBadgeVariant(level: SeverityLevel): "danger" | "caution" | "safe" {
  switch (level) {
    case "CRITICAL_WAVE":
      return "danger";
    case "ELEVATED":
      return "caution";
    default:
      return "safe";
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
                <span className="font-medium text-foreground">
                  {stripSimulatedLabel(item.campaign_label)}
                </span>
                {(item.is_simulated_seed || item.campaign_label.includes(SIMULATED_DATA_LABEL)) && (
                  <Badge variant="caution">{SIMULATED_DATA_LABEL}</Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Đơn vị bị nhái: <span className="text-foreground">{item.impersonated_lender ?? "Chưa xác định"}</span> · {TRAP_LABELS[item.dominant_scam_trap]}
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
            className="-ml-2 text-xs"
          >
            Mức độ
            <ArrowsDownUp size={14} aria-hidden="true" />
          </Button>
        ),
        cell: ({ row }) => (
          <Badge variant={severityBadgeVariant(row.original.severity_level)}>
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
                className="font-mono"
              >
                <FileMagnifyingGlass size={12} aria-hidden="true" />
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
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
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
          <MagnifyingGlass
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Tìm theo thương hiệu, chiến dịch..."
            aria-label="Tìm kiếm cụm chiến dịch"
            className="pl-9"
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
            >
              {lvl === "ALL" ? "Tất cả" : lvl}
            </Button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader className="bg-muted">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((header) => (
                  <TableHead key={header.id} className="px-3 text-xs font-medium text-muted-foreground">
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
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  Không tìm thấy chiến dịch phù hợp bộ lọc.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className="h-11 hover:bg-muted/50">
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="px-3 py-3 text-sm">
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
