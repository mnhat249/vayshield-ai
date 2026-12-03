"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Command } from "cmdk";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ArrowLeft,
  ArrowsClockwise,
  Code,
  Command as CommandIcon,
  Eye,
  Key,
  MagnifyingGlass,
  SignOut,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { ApiClientError } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  CampaignClustersTable,
  SIMULATED_DATA_LABEL,
  stripSimulatedLabel,
} from "@/components/v0-blocks/campaign-clusters-table";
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
  quorum: { label: "Thiết bị báo cáo độc lập", color: "var(--danger)" },
  nodes: { label: "Tài khoản mồi Pre-SIMO", color: "var(--primary)" },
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
      cluster_label: stripSimulatedLabel(cluster.campaign_label),
      evidence: [
        {
          channel: "VIETQR_CRYPTO_DECODED",
          reported_at: new Date().toISOString(),
          masked_snippet_vi: `${SIMULATED_DATA_LABEL} ${stripSimulatedLabel(cluster.campaign_label)}`,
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
 * VayShield Fraud Ops Studio (/workspace) — bảng điều khiển tối (.ops-dark).
 * CMDK (Cmd+K) + React Flow + TanStack Table + SIMO Copilot Drawer.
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
  const [simulationReason, setSimulationReason] = useState<string | null>(null);
  const [clustersSimulated, setClustersSimulated] = useState(false);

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
      setClustersSimulated(page.items.length === 0);
      setClusters(items);
      setSelectedClusterId((prev) => prev ?? items[0]?.cluster_id ?? null);
    } catch {
      setClustersSimulated(true);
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

  /**
   * Mở phiên Ops. Mã giám khảo CHỈ đến từ người dùng (ô nhập hoặc fragment `#judge=<mã>`),
   * không bao giờ nhúng vào bundle. Không có mã -> vào thẳng chế độ mô phỏng có thông báo,
   * không gọi /ops/auth/token (tránh 401 biết trước và tiêu rate-limit). Có mã mà backend từ
   * chối -> báo lỗi thật, giữ khóa, không âm thầm chuyển sang mô phỏng.
   */
  const startSession = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) {
      setSimulationMode(true);
      setSimulationReason(
        "Bạn chưa nhập mã tác nghiệp nên đang xem dữ liệu mô phỏng, chưa phải dữ liệu thật từ máy chủ. Nhập mã tác nghiệp để xem dữ liệu thật."
      );
      toast.info("Đã mở Fraud Ops Studio ở chế độ mô phỏng.");
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await loginOpsToken({
        grant_type: "judge_quick_login",
        judge_access_code: code,
      });
      setSession({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
        expiresAtMs: Date.now() + res.expires_in * 1000,
        roles: res.roles,
        isJudge: true,
      });
      setSimulationMode(false);
      setSimulationReason(null);
      toast.success("Đăng nhập Fraud Ops Studio thành công!");
    } catch (err) {
      if (err instanceof ApiClientError && err.status < 500) {
        // Máy chủ trả lời và từ chối (mã sai/hết hạn/quá nhiều lần): báo thật, giữ khóa.
        toast.error(err.message || "Mã truy cập chưa hợp lệ.");
        return;
      }
      // Không tới được máy chủ (mạng/5xx): nói rõ đang xem mô phỏng (EC-OPS16).
      setSimulationMode(true);
      setSimulationReason(
        "Chưa kết nối được máy chủ vận hành nên đang hiển thị dữ liệu mô phỏng, chưa phải dữ liệu thật. Thử đăng nhập lại bằng mã tác nghiệp khi có mạng."
      );
      toast.info("Đã mở Fraud Ops Studio ở chế độ mô phỏng.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Mã qua fragment `/workspace#judge=<mã>`: fragment không gửi lên server; đọc xong xoá ngay.
  const fragmentHandled = useRef(false);
  useEffect(() => {
    if (fragmentHandled.current || typeof window === "undefined") return;
    fragmentHandled.current = true;
    const match = /^#judge=(.+)$/.exec(window.location.hash);
    if (!match) return;
    let code = match[1];
    try {
      code = decodeURIComponent(code);
    } catch {
      // giữ nguyên chuỗi thô nếu không giải mã được
    }
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`
    );
    void startSession(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await startSession(quickCode);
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

  const showSimulationNotice = simulationMode || clustersSimulated;
  const simulationNotice =
    simulationReason ??
    "Máy chủ chưa trả được danh sách cụm thật nên đang hiển thị dữ liệu mô phỏng. Bấm Làm mới dữ liệu để thử lại.";

  const feedLabel = simulationMode
    ? "Mô phỏng cục bộ"
    : feedStatus === "live"
      ? "Live SSE kết nối"
      : "Đang chờ tín hiệu";

  return (
    <div className="ops-dark min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground")}
            >
              <ArrowLeft size={16} />
              App Người vay
            </Link>
            <span className="h-4 w-px bg-border" aria-hidden="true" />
            <p className="truncate text-sm font-semibold">VayShield Fraud Ops Studio</p>
            <Badge variant="outline" className="hidden sm:inline-flex">
              {simulationMode ? "Mô phỏng" : roleLabel}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            {isUnlocked && (
              <span className="mr-1 hidden items-center gap-2 text-xs text-muted-foreground md:flex">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    simulationMode || feedStatus === "live" ? "bg-safe" : "bg-muted-foreground"
                  )}
                  aria-hidden="true"
                />
                {feedLabel}
              </span>
            )}

            {isUnlocked && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCmdOpen(true)}
                className="hidden text-muted-foreground sm:inline-flex"
              >
                <MagnifyingGlass size={16} />
                <span>Tìm cụm / lệnh nhanh</span>
                <kbd className="inline-flex items-center gap-0.5 rounded border bg-muted px-1.5 font-mono text-xs">
                  <CommandIcon size={12} />K
                </kbd>
              </Button>
            )}

            <Link
              href="/developers"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Code size={16} />
              API Docs
            </Link>

            {isUnlocked && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  logout();
                  setSimulationMode(false);
                  setSimulationReason(null);
                  setClustersSimulated(false);
                  setClusters([]);
                  setSelectedClusterId(null);
                }}
                className="text-muted-foreground"
              >
                <SignOut size={16} />
                Đăng xuất
              </Button>
            )}
          </div>
        </div>
      </header>

      {!isUnlocked ? (
        <main className="mx-auto flex min-h-[calc(100dvh-48px)] max-w-lg items-center px-4 py-12">
          <div className="w-full space-y-6 rounded-lg border bg-card p-6 sm:p-8">
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Dành riêng cho khối phòng chống gian lận ngân hàng
              </p>
              <h1 className="type-title">Truy cập Fraud Ops Studio</h1>
              <p className="text-sm text-muted-foreground">
                Quan sát mạng lưới tài khoản mồi Pre-SIMO theo thời gian thực, kiểm tra quorum thiết
                bị độc lập và lập hồ sơ báo cáo SIMO.
              </p>
            </div>

            <Button
              type="button"
              size="lg"
              onClick={() => void startSession("")}
              disabled={isLoggingIn}
              className="h-auto min-h-12 w-full whitespace-normal py-2 text-center"
            >
              <Eye size={20} aria-hidden="true" />
              Mở ngay 1 chạm (Chế độ Trình diễn / Giám khảo)
            </Button>

            <div className="flex items-center gap-3">
              <div className="flex-1 border-t" />
              <span className="text-xs text-muted-foreground">hoặc nhập mã tác nghiệp</span>
              <div className="flex-1 border-t" />
            </div>

            <form onSubmit={handleLogin} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="ops-quick-code" className="text-sm font-medium">
                  Mã truy cập nhanh
                </Label>
                <div className="relative">
                  <Key
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    id="ops-quick-code"
                    type="password"
                    value={quickCode}
                    onChange={(e) => setQuickCode(e.target.value)}
                    placeholder="Nhập mã vận hành hoặc để trống để xem mô phỏng..."
                    className="pl-9"
                  />
                </div>
              </div>

              <Button
                type="submit"
                variant="outline"
                size="lg"
                disabled={isLoggingIn}
                className="w-full"
              >
                {isLoggingIn ? "Đang xác thực..." : "Đăng nhập bằng Mã tác nghiệp"}
              </Button>
            </form>
          </div>
        </main>
      ) : (
        <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
          {showSimulationNotice && (
            <p
              role="status"
              data-testid="ops-simulation-notice"
              className="rounded-lg border border-caution/40 bg-card p-3 text-sm text-foreground"
            >
              {simulationNotice}
            </p>
          )}
          <div className="grid grid-cols-2 divide-x divide-border rounded-lg border bg-card max-md:[&>*:nth-child(3)]:border-l-0 md:grid-cols-4">
            <div className="space-y-1 p-4">
              <p className="text-xs text-muted-foreground">Cụm chiến dịch theo dõi</p>
              <p className="type-title tabular-nums">{kpi.clusterCount}</p>
            </div>
            <div className="space-y-1 p-4">
              <p className="text-xs text-muted-foreground">Tài khoản đạt quorum ≥ 2</p>
              <p className="type-title tabular-nums text-danger">
                {kpi.quorumNodes} / {kpi.nodeCount}
              </p>
            </div>
            <div className="space-y-1 border-t p-4 md:border-t-0">
              <p className="text-xs text-muted-foreground">Tổng thiết bị báo cáo độc lập</p>
              <p className="type-title tabular-nums text-caution">{kpi.totalQuorumReports}</p>
            </div>
            <div className="space-y-1 border-t p-4 md:border-t-0">
              <p className="text-xs text-muted-foreground">Luồng tín hiệu trực tiếp</p>
              <p className="flex items-center gap-2 text-sm font-medium">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    simulationMode || feedStatus === "live" ? "bg-safe" : "bg-muted-foreground"
                  )}
                  aria-hidden="true"
                />
                {feedLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              value={activeView}
              onValueChange={(v) => setActiveView(v as typeof activeView)}
            >
              <TabsList>
                <TabsTrigger value="split">Song song</TabsTrigger>
                <TabsTrigger value="graph">Đồ thị Mule</TabsTrigger>
                <TabsTrigger value="table">Bảng cụm Pre-SIMO</TabsTrigger>
              </TabsList>
            </Tabs>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoadingClusters}
              onClick={() => void loadClusters()}
            >
              <ArrowsClockwise size={16} className={cn(isLoadingClusters && "animate-spin")} />
              Làm mới dữ liệu
            </Button>
          </div>

          <div
            className={cn(
              "grid gap-6",
              activeView === "split" ? "grid-cols-1 xl:grid-cols-12" : "grid-cols-1"
            )}
          >
            {(activeView === "split" || activeView === "graph") && (
              <section
                className={cn(
                  "space-y-3 rounded-lg border bg-card p-4",
                  activeView === "split" && "xl:col-span-7"
                )}
              >
                <div>
                  <h2 className="type-heading">Mạng lưới tài khoản mồi Pre-SIMO</h2>
                  <p className="text-xs text-muted-foreground">
                    Bấm vào bất kỳ tài khoản nào để mở ngăn kéo SIMO Copilot bên phải
                  </p>
                </div>
                <MuleNetworkFlow
                  clusters={activeCluster ? [activeCluster] : clusters}
                  liveSignals={liveSignals}
                  selectedNodeId={selectedNodeId}
                  onSelectMuleNode={(id) => void handleInspectNode(id, false)}
                />
              </section>
            )}

            {(activeView === "split" || activeView === "table") && (
              <div
                className={cn(
                  "space-y-6",
                  activeView === "split" && "xl:col-span-5"
                )}
              >
                <section className="space-y-3 rounded-lg border bg-card p-4">
                  <h2 className="type-heading">Cường độ báo cáo độc lập theo cụm</h2>
                  <ChartContainer config={WAVE_CHART_CONFIG} className="h-44 w-full">
                    <AreaChart data={waveData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Area
                        type="monotone"
                        dataKey="quorum"
                        stroke="var(--danger)"
                        fill="var(--danger)"
                        fillOpacity={0.18}
                      />
                      <Area
                        type="monotone"
                        dataKey="nodes"
                        stroke="var(--primary)"
                        fill="var(--primary)"
                        fillOpacity={0.15}
                      />
                    </AreaChart>
                  </ChartContainer>
                </section>

                {liveSignals.length > 0 && (
                  <section className="rounded-lg border bg-card p-4">
                    <h2 className="type-heading">Tín hiệu live mới nhất</h2>
                    <ul className="mt-2 divide-y text-sm">
                      {liveSignals.slice(0, 4).map((sig) => (
                        <li key={sig.signal_id} className="py-2">
                          {sig.summary_vi}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
          </div>

          <section className="space-y-3 rounded-lg border bg-card p-4">
            <h2 className="type-heading">Danh sách cụm chiến dịch &amp; tài khoản mồi</h2>
            <CampaignClustersTable
              clusters={clusters}
              onSelectMuleNode={(id) => void handleInspectNode(id, false)}
            />
          </section>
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
          className="fixed inset-0 z-50 flex items-start justify-center bg-background/80 backdrop-blur-sm px-4 pt-24"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-xl border bg-popover shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <Command className="text-foreground">
              <div className="flex items-center gap-2 border-b px-4 py-3">
                <MagnifyingGlass size={20} className="text-muted-foreground" />
                <Command.Input
                  autoFocus
                  placeholder="Tìm nhanh cụm lừa đảo, số tài khoản che hoặc lệnh..."
                  className="w-full bg-transparent text-sm placeholder:text-muted-foreground focus:outline-none"
                />
              </div>
              <Command.List className="max-h-72 overflow-y-auto p-2">
                <Command.Empty className="py-6 text-center text-xs text-muted-foreground">
                  Không tìm thấy kết quả phù hợp.
                </Command.Empty>
                <Command.Group
                  heading="Cụm chiến dịch Pre-SIMO"
                  className="text-xs text-muted-foreground"
                >
                  {clusters.map((c) => (
                    <Command.Item
                      key={c.cluster_id}
                      value={`${c.campaign_label} ${c.dominant_scam_trap}`}
                      onSelect={() => {
                        setSelectedClusterId(c.cluster_id);
                        setCmdOpen(false);
                      }}
                      className="mt-1 flex cursor-pointer items-center justify-between rounded-md px-3 py-2 text-sm text-foreground aria-selected:bg-muted"
                    >
                      <span className="truncate">{c.campaign_label}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {c.nodes.length} TK
                      </span>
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
