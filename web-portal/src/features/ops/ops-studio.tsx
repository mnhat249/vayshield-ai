"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Command } from "cmdk";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  IconActivity,
  IconArrowLeft,
  IconBroadcast,
  IconCode,
  IconCommand,
  IconEye,
  IconKey,
  IconLogout,
  IconNetwork,
  IconRefresh,
  IconSearch,
  IconShieldCheck,
  IconTable,
  IconUsersGroup,
} from "@tabler/icons-react";
import { toast } from "sonner";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { CampaignClustersTable } from "@/components/v0-blocks/campaign-clusters-table";
import { MuleNetworkFlow } from "@/components/v0-blocks/mule-network-flow";
import { SimoCopilotSheet } from "@/components/v0-blocks/simo-copilot-sheet";
import { useOpsLiveFeed } from "@/hooks/useOpsLiveFeed";
import {
  fetchOpsMuleClusters,
  fetchOpsSimoDossier,
  loginOpsToken,
  OFFLINE_SIMULATED_CLUSTERS,
} from "@/lib/ops-api";
import type { MuleCluster, OpsThreatSignalEvent, SimoDossier } from "@/lib/sse-types";
import { useOpsStore } from "@/stores/useOpsStore";
import { cn } from "@/lib/utils";

const WAVE_CHART_CONFIG: ChartConfig = {
  quorum: { label: "Thiết bị báo cáo độc lập", color: "#F87171" },
  nodes: { label: "Tài khoản mồi Pre-SIMO", color: "#2DD4BF" },
};

function buildOfflineSimulatedDossier(
  clusters: MuleCluster[],
  nodeId: string,
  unseal: boolean
): SimoDossier | null {
  for (const cluster of clusters) {
    const node = cluster.nodes.find((n) => n.node_id === nodeId);
    if (!node) continue;
    return {
      dossier_id: `sim-dossier-${node.node_id.slice(0, 8)}`,
      mule_node_id: node.node_id,
      bank_bin: node.bank_bin,
      masked_account_display: node.masked_account_display,
      account_holder_masked: "NGUYEN VAN *** [Mô phỏng]",
      unsealed_account_number: unseal
        ? `SIMULATED-${node.bank_bin}-${node.masked_account_display.slice(-4)}`
        : null,
      simo_dossier_status: node.simo_dossier_status,
      distinct_device_quorum: node.distinct_device_quorum,
      cluster_label: cluster.campaign_label,
      evidence: [
        {
          channel: "VIETQR_CRYPTO_DECODED",
          reported_at: new Date().toISOString(),
          masked_snippet_vi: `[Dữ liệu Mô phỏng Thực tiễn] ${cluster.campaign_label}`,
        },
      ],
      advisory_draft_vi:
        node.distinct_device_quorum >= 2
          ? "Cảnh báo Pre-SIMO: Đã đạt quorum ≥ 2 thiết bị độc lập báo cáo tài khoản thu phí mở khóa giả mạo. Khuyến nghị ngân hàng đặt cờ giám sát giao dịch ra."
          : "Đang theo dõi quorum độc lập (chưa đủ 2 thiết bị xác nhận).",
      generated_at: new Date().toISOString(),
      audit_chain_entry_hash: unseal ? "sha256:sim-audit-chain-0001e2e" : null,
    };
  }
  return null;
}

/**
 * VayShield Fraud Ops Studio (/workspace) — Chế độ tối kiến trúc chuẩn Midday / Twenty.
 * Sử dụng Tabler Icons + CMDK (Cmd+K) + React Flow + TanStack Table + SIMO Copilot Drawer.
 */
export function OpsStudio() {
  const session = useOpsStore((s) => s.session);
  const setSession = useOpsStore((s) => s.setSession);
  const logout = useOpsStore((s) => s.logout);
  const token = session?.accessToken ?? null;
  const roleLabel = session?.roles?.[0] ?? "B2B Console";

  const [quickCode, setQuickCode] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [simulationMode, setSimulationMode] = useState(false);

  const [clusters, setClusters] = useState<MuleCluster[]>([]);
  const [isLoadingClusters, setIsLoadingClusters] = useState(false);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"split" | "graph" | "table">("split");

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [dossier, setDossier] = useState<SimoDossier | null>(null);
  const [isLoadingDossier, setIsLoadingDossier] = useState(false);
  const [isUnsealing, setIsUnsealing] = useState(false);
  const [dossierError, setDossierError] = useState<string | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);

  const [liveSignals, setLiveSignals] = useState<OpsThreatSignalEvent[]>([]);

  const isUnlocked = Boolean(token) || simulationMode;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const loadClusters = useCallback(async () => {
    const simulatedCopy = [...OFFLINE_SIMULATED_CLUSTERS];
    if (simulationMode && !token) {
      setClusters(simulatedCopy);
      setSelectedClusterId((prev) => prev ?? simulatedCopy[0]?.cluster_id ?? null);
      return;
    }
    if (!token) return;
    setIsLoadingClusters(true);
    try {
      const page = await fetchOpsMuleClusters(token, { limit: 25 });
      const items = page.items.length > 0 ? [...page.items] : simulatedCopy;
      setClusters(items);
      setSelectedClusterId((prev) => prev ?? items[0]?.cluster_id ?? null);
    } catch {
      setClusters(simulatedCopy);
      setSelectedClusterId((prev) => prev ?? simulatedCopy[0]?.cluster_id ?? null);
      toast.info("Đang hiển thị dữ liệu mô phỏng Pre-SIMO cục bộ.");
    } finally {
      setIsLoadingClusters(false);
    }
  }, [simulationMode, token]);

  useEffect(() => {
    if (isUnlocked) {
      void loadClusters();
    }
  }, [isUnlocked, loadClusters]);

  const { status: feedStatus } = useOpsLiveFeed({
    enabled: Boolean(token) && !simulationMode,
    onSignal: (sig) => {
      setLiveSignals((prev) => [sig, ...prev].slice(0, 20));
    },
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCode.trim()) {
      setSimulationMode(true);
      toast.success("Đã mở Fraud Ops Studio ở chế độ Mô phỏng Thực tiễn!");
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await loginOpsToken({
        grant_type: "judge_quick_login",
        judge_access_code: quickCode.trim(),
      });
      setSession({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
        expiresAtMs: Date.now() + res.expires_in * 1000,
        roles: res.roles,
        isJudge: true,
      });
      setSimulationMode(false);
      toast.success("Đăng nhập Fraud Ops Studio thành công!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Mã truy cập chưa hợp lệ.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleInspectNode = async (nodeId: string, unseal = false) => {
    setSelectedNodeId(nodeId);
    setDossierError(null);
    if (unseal) {
      setIsUnsealing(true);
    } else {
      setIsLoadingDossier(true);
    }
    try {
      if (token && !simulationMode) {
        const res = await fetchOpsSimoDossier(token, { muleNodeId: nodeId, unseal });
        setDossier(res);
      } else {
        setDossier(buildOfflineSimulatedDossier(clusters, nodeId, unseal));
      }
    } catch (err) {
      setDossier(buildOfflineSimulatedDossier(clusters, nodeId, unseal));
      setDossierError(err instanceof Error ? err.message : null);
    } finally {
      setIsLoadingDossier(false);
      setIsUnsealing(false);
    }
  };

  const activeCluster = useMemo(
    () => clusters.find((c) => c.cluster_id === selectedClusterId) ?? clusters[0] ?? null,
    [clusters, selectedClusterId]
  );

  const kpi = useMemo(() => {
    const allNodes = clusters.flatMap((c) => c.nodes);
    const quorumNodes = allNodes.filter((n) => n.distinct_device_quorum >= 2).length;
    const totalQuorumReports = allNodes.reduce((acc, n) => acc + n.distinct_device_quorum, 0);
    return {
      clusterCount: clusters.length,
      nodeCount: allNodes.length,
      quorumNodes,
      totalQuorumReports,
    };
  }, [clusters]);

  const waveData = useMemo(
    () =>
      clusters.map((c, idx) => ({
        name: `Cụm ${idx + 1}`,
        quorum: c.nodes.reduce((sum, n) => sum + n.distinct_device_quorum, 0),
        nodes: c.nodes.length,
      })),
    [clusters]
  );

  return (
    <div className="ops-dark min-h-dvh bg-[#111316] text-[#F3F4F6]">
      <header className="sticky top-0 z-30 border-b border-[#262B34] bg-[#14171B]/95 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#262B34] bg-[#181B20] px-2.5 text-xs font-semibold text-[#9CA3AF] transition-colors hover:text-white"
            >
              <IconArrowLeft size={15} />
              App Người vay
            </Link>
            <div className="h-4 w-px bg-[#262B34]" />
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg border border-[#2DD4BF]/25 bg-[#132C2A] text-[#2DD4BF]">
                <IconShieldCheck size={18} />
              </span>
              <div>
                <p className="text-sm font-bold leading-none tracking-tight text-white">
                  VayShield Fraud Ops Studio
                </p>
                <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                  Pre-SIMO Mule Graph · {simulationMode ? "Mô phỏng Thực tiễn" : roleLabel}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isUnlocked && (
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="hidden sm:inline-flex h-8 items-center gap-2 rounded-lg border border-[#262B34] bg-[#181B20] px-3 text-xs text-[#9CA3AF] hover:border-[#2DD4BF]/40 hover:text-white"
              >
                <IconSearch size={14} />
                <span>Tìm cụm / lệnh nhanh</span>
                <kbd className="inline-flex items-center gap-0.5 rounded border border-[#2C323D] bg-[#111316] px-1.5 py-0.5 font-mono text-[10px] text-[#9CA3AF]">
                  <IconCommand size={10} />K
                </kbd>
              </button>
            )}

            <Link
              href="/developers"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#262B34] bg-[#181B20] px-3 text-xs font-semibold text-[#E5E7EB] hover:border-[#2DD4BF]/40"
            >
              <IconCode size={15} className="text-[#2DD4BF]" />
              API Docs
            </Link>

            {isUnlocked && (
              <button
                type="button"
                onClick={() => {
                  logout();
                  setSimulationMode(false);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#262B34] bg-[#181B20] px-2.5 text-xs font-semibold text-[#9CA3AF] hover:text-[#F87171]"
              >
                <IconLogout size={15} />
                Đăng xuất
              </button>
            )}
          </div>
        </div>
      </header>

      {!isUnlocked ? (
        <main className="mx-auto flex min-h-[calc(100dvh-60px)] max-w-lg items-center px-4 py-12">
          <div className="w-full space-y-6 rounded-2xl border border-[#262B34] bg-[#181B20] p-6 sm:p-8">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2DD4BF]/25 bg-[#132C2A] px-3 py-1 text-[11px] font-bold text-[#2DD4BF]">
                <IconNetwork size={14} />
                Dành riêng cho Khối Phòng chống Gian lận Ngân hàng
              </span>
              <h1 className="text-2xl font-extrabold tracking-tight text-white">
                Truy cập Fraud Ops Studio
              </h1>
              <p className="text-sm leading-relaxed text-[#9CA3AF]">
                Quan sát mạng lưới tài khoản mồi Pre-SIMO theo thời gian thực, kiểm tra quorum thiết
                bị độc lập và lập hồ sơ báo cáo SIMO.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setSimulationMode(true);
                toast.success("Đã mở Fraud Ops Studio ở chế độ Dữ liệu Mô phỏng!");
              }}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2DD4BF] px-4 text-sm font-extrabold text-[#0B1917] transition-colors hover:bg-[#14B8A6]"
            >
              <IconEye size={18} />
              Mở ngay 1 chạm (Chế độ Trình diễn / Giám khảo)
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-1 border-t border-[#262B34]" />
              <span className="px-3 text-xs font-medium text-[#6B7280]">hoặc nhập mã tác nghiệp</span>
              <div className="flex-1 border-t border-[#262B34]" />
            </div>

            <form onSubmit={handleLogin} className="space-y-3">
              <label className="block space-y-1.5 text-xs font-semibold text-[#D1D5DB]">
                <span>Mã truy cập nhanh Ops (JUDGE_OPS_QUICK_LOGIN_CODE)</span>
                <div className="relative">
                  <IconKey
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]"
                  />
                  <input
                    type="password"
                    value={quickCode}
                    onChange={(e) => setQuickCode(e.target.value)}
                    placeholder="Nhập mã vận hành hoặc để trống để xem mô phỏng..."
                    className="h-11 w-full rounded-xl border border-[#2C323D] bg-[#111316] pl-9 pr-3 text-sm text-white placeholder:text-[#6B7280] focus:border-[#2DD4BF] focus:outline-none"
                  />
                </div>
              </label>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#2C323D] bg-[#22262E] text-sm font-bold text-white hover:bg-[#2A303A] disabled:opacity-50"
              >
                {isLoggingIn ? "Đang xác thực..." : "Đăng nhập bằng Mã tác nghiệp"}
              </button>
            </form>
          </div>
        </main>
      ) : (
        <main className="mx-auto max-w-[1440px] space-y-5 p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[#262B34] bg-[#181B20] p-4">
              <p className="text-xs font-medium text-[#9CA3AF]">Cụm chiến dịch theo dõi</p>
              <p className="mt-1.5 tabular-nums-mono text-2xl font-extrabold text-white">
                {kpi.clusterCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#262B34] bg-[#181B20] p-4">
              <p className="text-xs font-medium text-[#9CA3AF]">Tài khoản đạt Quorum ≥ 2</p>
              <p className="mt-1.5 tabular-nums-mono text-2xl font-extrabold text-[#F87171]">
                {kpi.quorumNodes} / {kpi.nodeCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#262B34] bg-[#181B20] p-4">
              <p className="text-xs font-medium text-[#9CA3AF]">Tổng thiết bị báo cáo độc lập</p>
              <p className="mt-1.5 tabular-nums-mono text-2xl font-extrabold text-[#FBBF24]">
                {kpi.totalQuorumReports}
              </p>
            </div>
            <div className="rounded-xl border border-[#262B34] bg-[#181B20] p-4">
              <p className="text-xs font-medium text-[#9CA3AF]">Luồng tín hiệu trực tiếp</p>
              <p className="mt-1.5 flex items-center gap-2 text-sm font-bold text-[#34D399]">
                <IconBroadcast size={18} />
                {simulationMode
                  ? "Mô phỏng cục bộ"
                  : feedStatus === "live"
                    ? "Live SSE kết nối"
                    : "Đang chờ tín hiệu"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-[#262B34] bg-[#181B20] p-1">
              {[
                { id: "split", label: "Song song", icon: IconActivity },
                { id: "graph", label: "Đồ thị Mule", icon: IconNetwork },
                { id: "table", label: "Bảng cụm Pre-SIMO", icon: IconTable },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveView(tab.id as typeof activeView)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                      active
                        ? "bg-[#2DD4BF] text-[#0B1917]"
                        : "text-[#9CA3AF] hover:text-white"
                    )}
                  >
                    <Icon size={15} />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isLoadingClusters}
              onClick={() => void loadClusters()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#262B34] bg-[#181B20] px-3 text-xs font-bold text-[#E5E7EB] hover:border-[#2DD4BF]/50"
            >
              <IconRefresh size={15} className={cn(isLoadingClusters && "animate-spin")} />
              Làm mới dữ liệu
            </button>
          </div>

          <div
            className={cn(
              "grid gap-5",
              activeView === "split" ? "grid-cols-1 xl:grid-cols-12" : "grid-cols-1"
            )}
          >
            {(activeView === "split" || activeView === "graph") && (
              <div
                className={cn(
                  "rounded-2xl border border-[#262B34] bg-[#181B20] p-4",
                  activeView === "split" && "xl:col-span-7"
                )}
              >
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-white">
                      Mạng lưới tài khoản mồi Pre-SIMO
                    </h2>
                    <p className="text-xs text-[#9CA3AF]">
                      Bấm vào bất kỳ tài khoản nào để mở ngăn kéo SIMO Copilot bên phải
                    </p>
                  </div>
                  <IconUsersGroup size={18} className="text-[#2DD4BF]" />
                </div>
                <div className="h-[420px] overflow-hidden rounded-xl border border-[#262B34] bg-[#111316]">
                  <MuleNetworkFlow
                    clusters={activeCluster ? [activeCluster] : clusters}
                    liveSignals={liveSignals}
                    selectedNodeId={selectedNodeId}
                    onSelectMuleNode={(id) => void handleInspectNode(id, false)}
                  />
                </div>
              </div>
            )}

            {(activeView === "split" || activeView === "table") && (
              <div
                className={cn(
                  "space-y-5",
                  activeView === "split" && "xl:col-span-5"
                )}
              >
                <div className="rounded-2xl border border-[#262B34] bg-[#181B20] p-4">
                  <h2 className="mb-3 text-sm font-bold text-white">
                    Cường độ báo cáo độc lập theo cụm
                  </h2>
                  <ChartContainer config={WAVE_CHART_CONFIG} className="h-44 w-full">
                    <AreaChart data={waveData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#262B34" />
                      <XAxis dataKey="name" stroke="#9CA3AF" fontSize={11} />
                      <YAxis stroke="#9CA3AF" fontSize={11} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Area
                        type="monotone"
                        dataKey="quorum"
                        stroke="#F87171"
                        fill="#F87171"
                        fillOpacity={0.18}
                      />
                      <Area
                        type="monotone"
                        dataKey="nodes"
                        stroke="#2DD4BF"
                        fill="#2DD4BF"
                        fillOpacity={0.15}
                      />
                    </AreaChart>
                  </ChartContainer>
                </div>

                {liveSignals.length > 0 && (
                  <div className="space-y-2 rounded-2xl border border-[#262B34] bg-[#181B20] p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#2DD4BF]">
                      Tín hiệu Live mới nhất
                    </p>
                    {liveSignals.slice(0, 4).map((sig) => (
                      <div
                        key={sig.signal_id}
                        className="rounded-lg border border-[#262B34] bg-[#111316] px-3 py-2 text-xs text-[#E5E7EB]"
                      >
                        {sig.summary_vi}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#262B34] bg-[#181B20] p-4">
            <h2 className="mb-3 text-sm font-bold text-white">
              Danh sách cụm chiến dịch &amp; tài khoản mồi
            </h2>
            <CampaignClustersTable
              clusters={clusters}
              onSelectMuleNode={(id) => void handleInspectNode(id, false)}
            />
          </div>
        </main>
      )}

      <SimoCopilotSheet
        open={Boolean(selectedNodeId)}
        onOpenChange={(open) => {
          if (!open) setSelectedNodeId(null);
        }}
        dossier={dossier}
        isLoading={isLoadingDossier}
        isUnsealing={isUnsealing}
        errorMessage={dossierError}
        onRequestUnseal={async (nodeId) => {
          await handleInspectNode(nodeId, true);
        }}
      />

      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-24 backdrop-blur-xs"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#2C323D] bg-[#181B20] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <Command className="text-[#F3F4F6]">
              <div className="flex items-center gap-2 border-b border-[#262B34] px-4 py-3">
                <IconSearch size={18} className="text-[#9CA3AF]" />
                <Command.Input
                  autoFocus
                  placeholder="Tìm nhanh cụm lừa đảo, số tài khoản che hoặc lệnh..."
                  className="w-full bg-transparent text-sm text-white placeholder:text-[#6B7280] focus:outline-none"
                />
              </div>
              <Command.List className="max-h-72 overflow-y-auto p-2">
                <Command.Empty className="py-6 text-center text-xs text-[#9CA3AF]">
                  Không tìm thấy kết quả phù hợp.
                </Command.Empty>
                <Command.Group heading="Cụm chiến dịch Pre-SIMO" className="text-xs text-[#9CA3AF]">
                  {clusters.map((c) => (
                    <Command.Item
                      key={c.cluster_id}
                      value={`${c.campaign_label} ${c.dominant_scam_trap}`}
                      onSelect={() => {
                        setSelectedClusterId(c.cluster_id);
                        setCmdOpen(false);
                      }}
                      className="mt-1 flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm text-white aria-selected:bg-[#22262E]"
                    >
                      <span className="truncate">{c.campaign_label}</span>
                      <span className="font-mono text-xs text-[#2DD4BF]">{c.nodes.length} TK</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              </Command.List>
            </Command>
          </div>
        </div>
      )}
    </div>
  );
}
