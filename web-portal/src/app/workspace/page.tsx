"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import {
  Activity,
  Code2,
  Columns3,
  Eye,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Network,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Table2,
  Users,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

const WAVE_CHART_CONFIG: ChartConfig = {
  quorum: {
    label: "Thiết bị báo cáo độc lập",
    color: "#ef4444",
  },
  nodes: {
    label: "Tài khoản mồi Pre-SIMO",
    color: "#38bdf8",
  },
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
      account_holder_masked: null,
      unsealed_account_number: unseal ? `SIMULATED-${node.masked_account_display}` : null,
      simo_dossier_status: node.simo_dossier_status,
      distinct_device_quorum: node.distinct_device_quorum,
      cluster_label: cluster.campaign_label,
      evidence: [
        {
          channel: "VIETQR_CRYPTO_DECODED",
          reported_at: cluster.last_seen_at,
          masked_snippet_vi: `Mã VietQR giải mã được từ ảnh người dùng gửi, tài khoản nhận ${node.masked_account_display}.`,
        },
        {
          channel: "OCR_RECEIPT_EXTRACTED",
          reported_at: cluster.first_seen_at,
          masked_snippet_vi: `Biên lai đọc bằng OCR (đã che PII nạn nhân), tài khoản nhận ${node.masked_account_display}.`,
        },
      ],
      advisory_draft_vi: `[Bản tin mẫu · Dữ liệu Mô phỏng Thực tiễn]\nCảnh báo khách hàng ${cluster.impersonated_lender ?? "tổ chức tài chính"}: Hiện ghi nhận chiến dịch mạo danh yêu cầu chuyển tiền trước khi giải ngân. Tuyệt đối KHÔNG chuyển bất kỳ khoản phí nào vào tài khoản cá nhân hoặc mã QR gửi qua Zalo.`,
      generated_at: new Date().toISOString(),
      audit_chain_entry_hash: unseal ? "offline-simulated-preview-no-chain-write" : null,
    };
  }
  return null;
}

function OpsWorkspaceContent() {
  const searchParams = useSearchParams();
  const judgeCodeFromUrl = searchParams.get("judge_code") ?? "";

  const session = useOpsStore((s) => s.session);
  const offlinePreviewMode = useOpsStore((s) => s.offlinePreviewMode);
  const clusters = useOpsStore((s) => s.clusters);
  const liveSignals = useOpsStore((s) => s.liveSignals);
  const selectedNodeId = useOpsStore((s) => s.selectedNodeId);
  const activeDossier = useOpsStore((s) => s.activeDossier);

  const setSession = useOpsStore((s) => s.setSession);
  const setOfflinePreviewMode = useOpsStore((s) => s.setOfflinePreviewMode);
  const setClusters = useOpsStore((s) => s.setClusters);
  const pushLiveSignal = useOpsStore((s) => s.pushLiveSignal);
  const setSelectedNodeId = useOpsStore((s) => s.setSelectedNodeId);
  const setActiveDossier = useOpsStore((s) => s.setActiveDossier);
  const logout = useOpsStore((s) => s.logout);

  const [loginMode, setLoginMode] = useState<"judge" | "password">("judge");
  const [judgeCode, setJudgeCode] = useState(judgeCodeFromUrl);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [isLoadingClusters, setIsLoadingClusters] = useState(false);
  const [dossierOpen, setDossierOpen] = useState(false);
  const [isLoadingDossier, setIsLoadingDossier] = useState(false);
  const [isUnsealing, setIsUnsealing] = useState(false);
  const [dossierError, setDossierError] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<"graph" | "table">("graph");

  const loadClusters = useCallback(
    async (accessToken: string) => {
      setIsLoadingClusters(true);
      try {
        const page = await fetchOpsMuleClusters(accessToken, { limit: 50 });
        setClusters(page.items);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Chưa tải được danh sách cụm tài khoản mồi."
        );
      } finally {
        setIsLoadingClusters(false);
      }
    },
    [setClusters]
  );

  useEffect(() => {
    if (session?.accessToken) {
      void loadClusters(session.accessToken);
    }
  }, [loadClusters, session?.accessToken]);

  const handleLiveSignal = useCallback(
    (signal: OpsThreatSignalEvent) => {
      pushLiveSignal(signal);
      toast.warning(`Tín hiệu mới [${signal.severity_level}]: ${signal.summary_vi}`, {
        duration: 6000,
      });
      if (session?.accessToken) {
        void loadClusters(session.accessToken);
      }
    },
    [loadClusters, pushLiveSignal, session?.accessToken]
  );

  const { status: feedStatus, reconnect: reconnectFeed } = useOpsLiveFeed({
    enabled: Boolean(session?.accessToken) && !offlinePreviewMode,
    onSignal: handleLiveSignal,
  });

  const handleJudgeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!judgeCode.trim()) {
      setLoginError("Vui lòng nhập mã Giám khảo VIP (từ Tờ A4 hoặc biến môi trường).");
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await loginOpsToken({
        grant_type: "judge_quick_login",
        judge_access_code: judgeCode.trim(),
      });
      setSession({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
        expiresAtMs: Date.now() + res.expires_in * 1000,
        roles: res.roles,
        isJudge: true,
      });
      toast.success("Đăng nhập Giám khảo VIP thành công!");
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : "Mã Giám khảo chưa đúng hoặc máy chủ chưa chạy."
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!username.trim() || !password) {
      setLoginError("Vui lòng nhập đủ tên đăng nhập và mật khẩu.");
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await loginOpsToken({
        grant_type: "password",
        username: username.trim(),
        password,
      });
      setSession({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
        expiresAtMs: Date.now() + res.expires_in * 1000,
        roles: res.roles,
        isJudge: false,
      });
      toast.success("Đăng nhập Chuyên viên Fraud Ops thành công!");
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : "Sai tài khoản hoặc mật khẩu."
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const enterOfflinePreview = () => {
    setOfflinePreviewMode(true);
    setClusters([...OFFLINE_SIMULATED_CLUSTERS]);
    toast.info("Đang xem trước giao diện với 3 cụm [Dữ liệu Mô phỏng Thực tiễn].");
  };

  const handleSelectMuleNode = useCallback(
    async (nodeId: string) => {
      setSelectedNodeId(nodeId);
      setDossierOpen(true);
      setDossierError(null);

      if (offlinePreviewMode || !session?.accessToken) {
        const sim = buildOfflineSimulatedDossier(clusters, nodeId, false);
        setActiveDossier(sim);
        return;
      }

      setIsLoadingDossier(true);
      try {
        const dossier = await fetchOpsSimoDossier(session.accessToken, {
          muleNodeId: nodeId,
          unseal: false,
        });
        setActiveDossier(dossier);
      } catch (err) {
        setDossierError(
          err instanceof Error ? err.message : "Không tải được hồ sơ SIMO cho tài khoản này."
        );
      } finally {
        setIsLoadingDossier(false);
      }
    },
    [clusters, offlinePreviewMode, session?.accessToken, setActiveDossier, setSelectedNodeId]
  );

  const handleRequestUnseal = async (nodeId: string) => {
    setIsUnsealing(true);
    try {
      if (offlinePreviewMode || !session?.accessToken) {
        const sim = buildOfflineSimulatedDossier(clusters, nodeId, true);
        setActiveDossier(sim);
        toast.info("Đã hiển thị số tài khoản mô phỏng (chế độ ngoại tuyến).");
        return;
      }
      const dossier = await fetchOpsSimoDossier(session.accessToken, {
        muleNodeId: nodeId,
        unseal: true,
      });
      setActiveDossier(dossier);
      toast.success("Đã mở niêm phong và ghi dấu Hash-Chain kiểm toán!");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể mở niêm phong (tài khoản giám khảo chỉ mở được node mô phỏng)."
      );
    } finally {
      setIsUnsealing(false);
    }
  };

  // Chỉ số KPI thật tính từ dữ liệu cụm hiện tại (tabular-nums)
  const kpi = useMemo(() => {
    const allNodes = clusters.flatMap((c) => c.nodes);
    const criticalWaves = clusters.filter((c) => c.severity_level === "CRITICAL_WAVE").length;
    const quorumReached = allNodes.filter(
      (n) => n.simo_dossier_status === "QUORUM_REACHED" || n.simo_dossier_status === "EXPORTED_TO_SIMO"
    ).length;
    const totalReporters = allNodes.reduce((acc, n) => acc + n.distinct_device_quorum, 0);
    return {
      totalClusters: clusters.length,
      criticalWaves,
      totalNodes: allNodes.length,
      quorumReached,
      totalReporters,
      liveCount: liveSignals.length,
    };
  }, [clusters, liveSignals.length]);

  const waveChartData = useMemo(
    () =>
      clusters.map((c, idx) => ({
        name: c.impersonated_lender?.split(" ")[0] ?? `Cụm ${idx + 1}`,
        nodes: c.nodes.length,
        quorum: c.nodes.reduce((sum, n) => sum + n.distinct_device_quorum, 0),
      })),
    [clusters]
  );

  const isEntered = Boolean(session?.accessToken) || offlinePreviewMode;

  if (!isEntered) {
    return (
      <div className="min-h-dvh bg-slate-950 text-slate-100 flex flex-col">
        <header className="border-b border-slate-800 bg-slate-950/90 px-6 py-4">
          <div className="mx-auto flex max-w-5xl items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <ShieldCheck className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-bold text-white leading-none">VayShield Fraud Ops</p>
                <p className="text-xs text-slate-400">B2B Pre-SIMO Intelligence Workspace</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/developers"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-900"
              >
                <Code2 className="size-4" aria-hidden="true" />
                Tài liệu API
              </Link>
              <Link
                href="/"
                className="inline-flex h-9 items-center rounded-lg px-3 text-xs font-semibold text-slate-300 hover:bg-slate-900"
              >
                ← Trang Người vay
              </Link>
            </div>
          </div>
        </header>

        <main id="main-content" className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-10">
          <Card className="w-full border border-slate-800 bg-slate-900 text-slate-100 shadow-2xl">
            <CardHeader>
              <Badge className="w-fit bg-emerald-950 text-emerald-300 border border-emerald-700">
                RBAC · FRAUD_ANALYST
              </Badge>
              <CardTitle className="mt-2 text-2xl font-bold text-white">
                Đăng nhập Bàn làm việc Fraud Ops
              </CardTitle>
              <CardDescription className="text-sm text-slate-400">
                Giám sát đồ thị tài khoản mồi Pre-SIMO thời gian thực và duyệt hồ sơ SIMO NHNN.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <Tabs
                value={loginMode}
                onValueChange={(v) => {
                  setLoginMode(v as "judge" | "password");
                  setLoginError(null);
                }}
              >
                <TabsList className="grid w-full grid-cols-2 bg-slate-950 p-1">
                  <TabsTrigger value="judge" className="text-xs font-bold data-active:bg-slate-800 data-active:text-white">
                    <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />
                    Giám khảo VIP
                  </TabsTrigger>
                  <TabsTrigger value="password" className="text-xs font-bold data-active:bg-slate-800 data-active:text-white">
                    <KeyRound className="mr-1.5 size-3.5" aria-hidden="true" />
                    Chuyên viên Ops
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="judge" className="mt-4">
                  <form onSubmit={handleJudgeLogin} className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="ops-judge-code" className="text-sm font-semibold text-slate-200">
                        Mã truy cập Giám khảo VIP
                      </Label>
                      <Input
                        id="ops-judge-code"
                        value={judgeCode}
                        onChange={(e) => setJudgeCode(e.target.value)}
                        placeholder="Nhập JUDGE_OPS_QUICK_LOGIN_CODE..."
                        className="h-11 border-slate-700 bg-slate-950 text-base text-white"
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={isLoggingIn}
                      className="h-12 w-full bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700"
                    >
                      {isLoggingIn ? (
                        <>
                          <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                          Đang xác thực JWT...
                        </>
                      ) : (
                        "Vào nhanh Bàn làm việc (Giám khảo VIP)"
                      )}
                    </Button>
                  </form>
                </TabsContent>

                <TabsContent value="password" className="mt-4">
                  <form onSubmit={handlePasswordLogin} className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="ops-username" className="text-sm font-semibold text-slate-200">
                        Email chuyên viên
                      </Label>
                      <Input
                        id="ops-username"
                        type="email"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="analyst@bank.vn"
                        className="h-11 border-slate-700 bg-slate-950 text-base text-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ops-password" className="text-sm font-semibold text-slate-200">
                        Mật khẩu
                      </Label>
                      <Input
                        id="ops-password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="h-11 border-slate-700 bg-slate-950 text-base text-white"
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={isLoggingIn}
                      className="h-12 w-full bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700"
                    >
                      {isLoggingIn ? "Đang đăng nhập..." : "Đăng nhập"}
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>

              {loginError && (
                <p role="alert" className="rounded-lg bg-red-950/80 border border-red-800 px-3 py-2 text-sm text-red-200">
                  {loginError}
                </p>
              )}

              <Separator className="bg-slate-800" />

              <div className="space-y-2 text-center">
                <p className="text-xs text-slate-400">
                  Chưa bật Backend FastAPI cục bộ? Xem giao diện với 3 cụm mô phỏng gắn nhãn rõ:
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={enterOfflinePreview}
                  className="h-10 w-full border-slate-700 bg-slate-950 text-xs font-bold text-amber-300 hover:bg-slate-800"
                >
                  <Eye className="mr-1.5 size-4" aria-hidden="true" />
                  Mở chế độ Xem trước Ngoại tuyến (3 cụm mô phỏng)
                </Button>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
      {/* Sidebar trái Enterprise Dark Mode (File 5 v4.0 §3.1) */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-900/80 p-4 flex flex-col justify-between gap-4">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-bold text-white leading-none">VayShield Ops</p>
              <p className="mt-0.5 text-xs text-slate-400">Pre-SIMO Command</p>
            </div>
          </div>

          <nav aria-label="Điều hướng B2B Fraud Ops" className="space-y-1">
            <button
              type="button"
              onClick={() => setActiveNav("graph")}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${
                activeNav === "graph"
                  ? "bg-emerald-600/20 text-emerald-300 border border-emerald-700/50"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Network className="size-4" aria-hidden="true" />
              Đồ thị Tài khoản Mồi
            </button>
            <button
              type="button"
              onClick={() => setActiveNav("table")}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${
                activeNav === "table"
                  ? "bg-emerald-600/20 text-emerald-300 border border-emerald-700/50"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Table2 className="size-4" aria-hidden="true" />
              Danh sách Chiến dịch
            </button>
            <Link
              href="/developers"
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <Code2 className="size-4" aria-hidden="true" />
              Tài liệu API (/developers)
            </Link>
            <Link
              href="/sandbox-split"
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold text-amber-300 hover:bg-slate-800"
            >
              <Columns3 className="size-4" aria-hidden="true" />
              Xem song song 3 màn hình
            </Link>
          </nav>
        </div>

        <div className="space-y-2 border-t border-slate-800 pt-4">
          <Link
            href="/"
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <LayoutDashboard className="size-4" aria-hidden="true" />
            Về trang Người đi vay (/)
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => logout()}
            className="w-full justify-start text-xs font-semibold text-red-400 hover:bg-red-950/60 hover:text-red-300"
          >
            <LogOut className="mr-2 size-4" aria-hidden="true" />
            Đăng xuất phiên Ops
          </Button>
        </div>
      </aside>

      {/* Khu vực nội dung chính */}
      <main id="main-content" className="flex-1 p-5 space-y-5 overflow-x-hidden">
        {/* Thanh trạng thái trên cùng */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-white">
              Fintech Fraud &amp; Trust Ops Workspace
            </h1>
            <p className="text-sm text-slate-400">
              Cảnh báo sớm làn sóng mạo danh thương hiệu &amp; tài khoản mồi Pre-SIMO.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {offlinePreviewMode ? (
              <Badge className="bg-amber-950 text-amber-300 border border-amber-700 px-3 py-1">
                Chế độ xem trước ngoại tuyến · [Dữ liệu Mô phỏng Thực tiễn]
              </Badge>
            ) : (
              <Badge
                className={
                  feedStatus === "live"
                    ? "bg-emerald-950 text-emerald-300 border border-emerald-700 px-3 py-1"
                    : "bg-amber-950 text-amber-300 border border-amber-700 px-3 py-1"
                }
              >
                <Radio className="mr-1.5 size-3.5" aria-hidden="true" />
                {feedStatus === "live"
                  ? "Live Feed SSE: Đang lắng nghe"
                  : feedStatus === "connecting"
                    ? "Đang kết nối SSE..."
                    : "Đang kết nối lại SSE..."}
              </Badge>
            )}

            {session?.accessToken && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void loadClusters(session.accessToken);
                  if (feedStatus !== "live") void reconnectFeed();
                }}
                className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
              >
                <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
                Làm mới
              </Button>
            )}
          </div>
        </div>

        {/* 4 THẺ KPI (tabular-nums) */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="border-slate-800 bg-slate-900 text-slate-100">
            <CardHeader className="pb-1">
              <CardDescription className="text-xs font-semibold uppercase text-slate-400">
                Cụm chiến dịch theo dõi
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-baseline justify-between">
              <span className="font-mono text-3xl font-extrabold tabular-nums text-white">
                {kpi.totalClusters}
              </span>
              <Badge className="bg-red-950 text-red-300 border border-red-800 text-xs">
                {kpi.criticalWaves} sóng CRITICAL
              </Badge>
            </CardContent>
          </Card>

          <Card className="border-slate-800 bg-slate-900 text-slate-100">
            <CardHeader className="pb-1">
              <CardDescription className="text-xs font-semibold uppercase text-slate-400">
                Tài khoản mồi Pre-SIMO
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-baseline justify-between">
              <span className="font-mono text-3xl font-extrabold tabular-nums text-sky-300">
                {kpi.totalNodes}
              </span>
              <span className="text-xs font-semibold text-emerald-400">
                {kpi.quorumReached} đủ Quorum SIMO
              </span>
            </CardContent>
          </Card>

          <Card className="border-slate-800 bg-slate-900 text-slate-100">
            <CardHeader className="pb-1">
              <CardDescription className="text-xs font-semibold uppercase text-slate-400">
                Thiết bị báo cáo độc lập
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-baseline justify-between">
              <span className="font-mono text-3xl font-extrabold tabular-nums text-emerald-400">
                {kpi.totalReporters}
              </span>
              <Users className="size-5 text-slate-500" aria-hidden="true" />
            </CardContent>
          </Card>

          <Card className="border-slate-800 bg-slate-900 text-slate-100">
            <CardHeader className="pb-1">
              <CardDescription className="text-xs font-semibold uppercase text-slate-400">
                Tín hiệu SSE trực tiếp
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-baseline justify-between">
              <span className="font-mono text-3xl font-extrabold tabular-nums text-amber-300">
                {kpi.liveCount}
              </span>
              <Activity className="size-5 text-amber-400" aria-hidden="true" />
            </CardContent>
          </Card>
        </div>

        {/* Khu vực Đồ thị React Flow + Biểu đồ làn sóng */}
        {isLoadingClusters ? (
          <Skeleton className="h-[420px] w-full rounded-xl bg-slate-900" />
        ) : (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <Card className="border-slate-800 bg-slate-900 text-slate-100 xl:col-span-2">
              <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-lg font-bold text-white">
                    Đồ thị Mạng lưới Tài khoản Mồi (Pre-SIMO Mule Graph)
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-400">
                    Bấm vào bất kỳ nút số tài khoản nào để mở AI Fraud Copilot &amp; Hồ sơ SIMO bên phải.
                  </CardDescription>
                </div>
                <Badge variant="outline" className="border-slate-700 text-xs text-slate-300">
                  @xyflow/react · Auto Dagre 60fps
                </Badge>
              </CardHeader>
              <CardContent>
                <MuleNetworkFlow
                  clusters={clusters}
                  liveSignals={liveSignals}
                  selectedNodeId={selectedNodeId}
                  onSelectMuleNode={(id) => void handleSelectMuleNode(id)}
                />
              </CardContent>
            </Card>

            <Card className="border-slate-800 bg-slate-900 text-slate-100 flex flex-col">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-bold text-white">
                  Cường độ báo cáo theo cụm chiến dịch
                </CardTitle>
                <CardDescription className="text-xs text-slate-400">
                  Số thiết bị độc lập báo cáo vs. số tài khoản mồi
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 flex-1">
                {waveChartData.length > 0 && (
                  <ChartContainer config={WAVE_CHART_CONFIG} className="h-[190px] w-full">
                    <AreaChart data={waveChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} />
                      <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Area
                        type="monotone"
                        dataKey="quorum"
                        stroke="var(--color-quorum)"
                        fill="var(--color-quorum)"
                        fillOpacity={0.22}
                      />
                      <Area
                        type="monotone"
                        dataKey="nodes"
                        stroke="var(--color-nodes)"
                        fill="var(--color-nodes)"
                        fillOpacity={0.22}
                      />
                    </AreaChart>
                  </ChartContainer>
                )}

                <Separator className="bg-slate-800" />

                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Luồng tín hiệu trực tiếp (SSE)
                  </p>
                  {liveSignals.length === 0 ? (
                    <Alert className="border-slate-800 bg-slate-950 text-slate-300">
                      <ShieldAlert className="size-4 text-slate-400" aria-hidden="true" />
                      <AlertTitle className="text-xs font-bold text-slate-200">
                        Đang chờ tín hiệu mới từ Trạm 2 / B2B Webhook
                      </AlertTitle>
                      <AlertDescription className="text-xs text-slate-400">
                        Khi có người dùng soi hợp đồng chứa mã VietQR lừa đảo ở `/`, nút mới sẽ tự nảy lên đồ thị không cần tải lại trang.
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <ul className="space-y-2 max-h-44 overflow-y-auto pr-1">
                      {liveSignals.slice(0, 6).map((sig) => (
                        <li
                          key={sig.signal_id}
                          className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Badge className="bg-red-700 text-white text-[10px]">
                              {sig.kind}
                            </Badge>
                            <span className="font-mono text-slate-400">
                              {new Date(sig.occurred_at).toLocaleTimeString("vi-VN")}
                            </span>
                          </div>
                          <p className="text-slate-200">{sig.summary_vi}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* BẢNG CHIẾN DỊCH (@tanstack/react-table) */}
        <Card className="border-slate-800 bg-slate-900 text-slate-100">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-bold text-white">
              Danh sách Cụm Chiến dịch Lừa đảo (Campaign Clusters)
            </CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Tìm kiếm, lọc theo mức độ nghiêm trọng và bấm vào mã tài khoản mồi để mở hồ sơ SIMO Copilot.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CampaignClustersTable
              clusters={clusters}
              onSelectMuleNode={(id) => void handleSelectMuleNode(id)}
            />
          </CardContent>
        </Card>
      </main>

      <SimoCopilotSheet
        open={dossierOpen}
        onOpenChange={setDossierOpen}
        dossier={activeDossier}
        isLoading={isLoadingDossier}
        isUnsealing={isUnsealing}
        errorMessage={dossierError}
        onRequestUnseal={handleRequestUnseal}
      />
    </div>
  );
}

export default function WorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-slate-950 p-8">
          <Skeleton className="h-96 w-full rounded-2xl bg-slate-900" />
        </div>
      }
    >
      <OpsWorkspaceContent />
    </Suspense>
  );
}
