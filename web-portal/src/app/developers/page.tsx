"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { toast } from "sonner";
import {
  BookOpen,
  Code2,
  Copy,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Send,
  ShieldCheck,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getApiBaseUrl } from "@/lib/api-client";
import { computeHmacSha256Hex, sendB2bDisbursementShield } from "@/lib/ops-api";
import type {
  AmountBucketTier,
  DisbursementShieldResponse,
  LoanProductType,
} from "@/lib/sse-types";

const ScalarOpenApiViewer = dynamic(
  () =>
    import("@/components/v0-blocks/scalar-openapi-viewer").then(
      (mod) => mod.ScalarOpenApiViewer
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[680px] w-full rounded-xl bg-slate-900" />,
  }
);

const TIER_OPTIONS: AmountBucketTier[] = [
  "TIER_UNDER_3M",
  "TIER_3M_10M",
  "TIER_10M_30M",
  "TIER_30M_100M",
  "TIER_OVER_100M",
];

const PRODUCT_OPTIONS: LoanProductType[] = [
  "CASH_CONSUMER_LOAN",
  "POS_INSTALLMENT_LOAN",
  "BNPL_CREDIT_LINE",
  "CREDIT_CARD_CASH_ADVANCE",
  "ASSET_SECURED_LOAN",
  "OTHER",
];

export default function DevelopersPortalPage() {
  const apiBase = getApiBaseUrl();
  const [specSource, setSpecSource] = useState<"local" | "live">("local");

  // Bộ ký & bắn thử Webhook B2B thật bằng WebCrypto HMAC-SHA256
  const [partnerKey, setPartnerKey] = useState("partner_demo_bank");
  const [partnerSecret, setPartnerSecret] = useState("");
  const [sharedPepper, setSharedPepper] = useState("");
  const [phoneE164, setPhoneE164] = useState("+84901234567");
  const [amountTier, setAmountTier] = useState<AmountBucketTier>("TIER_10M_30M");
  const [productType, setProductType] = useState<LoanProductType>("CASH_CONSUMER_LOAN");
  const [durationHours, setDurationHours] = useState(24);

  const [computedBlindHmac, setComputedBlindHmac] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [webhookResult, setWebhookResult] = useState<{
    ok: boolean;
    signatureHeader?: string;
    timestamp?: number;
    response?: DisbursementShieldResponse;
    error?: string;
  } | null>(null);

  const handleComputeBlindIndex = async () => {
    if (!sharedPepper.trim()) {
      toast.error("Nhập pepper chia sẻ (PEPPER_B2B_PHONE) để tính blind index HMAC-SHA256.");
      return;
    }
    const hex = await computeHmacSha256Hex(sharedPepper.trim(), phoneE164.trim());
    setComputedBlindHmac(hex);
    toast.success("Đã băm SĐT E.164 thành blind index 64 ký tự hex (không gửi SĐT thô)!");
  };

  const handleFireWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerKey.trim() || !partnerSecret.trim()) {
      toast.error("Vui lòng nhập Partner Key và HMAC Secret của đối tác.");
      return;
    }
    const blindHmac =
      computedBlindHmac ||
      (sharedPepper.trim()
        ? await computeHmacSha256Hex(sharedPepper.trim(), phoneE164.trim())
        : null);
    if (!blindHmac || !/^[0-9a-f]{64}$/.test(blindHmac)) {
      toast.error("Cần tính blind index 64 ký tự hex từ SĐT E.164 + Pepper trước khi gửi.");
      return;
    }
    setComputedBlindHmac(blindHmac);
    setIsSending(true);
    setWebhookResult(null);

    const idemKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `b2b-dev-${crypto.randomUUID()}`
        : `b2b-dev-${Date.now()}`;

    try {
      const result = await sendB2bDisbursementShield({
        partnerKey: partnerKey.trim(),
        partnerSecret: partnerSecret.trim(),
        idempotencyKey: idemKey,
        payload: {
          borrower_phone_blind_hmac: blindHmac,
          amount_bucket_tier: amountTier,
          product_type: productType,
          shield_duration_hours: durationHours,
          elevated_campaign_watch: false,
        },
      });
      setWebhookResult({
        ok: true,
        signatureHeader: result.signatureHeader,
        timestamp: result.timestamp,
        response: result.response,
      });
      toast.success("Webhook B2B phản hồi 202 Accepted!");
    } catch (err) {
      setWebhookResult({
        ok: false,
        error: err instanceof Error ? err.message : "Webhook bị từ chối.",
      });
    } finally {
      setIsSending(false);
    }
  };

  const copyCurlTemplate = async () => {
    const cmd = [
      `curl -X POST "${apiBase}/api/v1/b2b/disbursement-shield" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -H "X-VayShield-Partner-Key: ${partnerKey}" \\`,
      `  -H "X-VayShield-Timestamp: $(date +%s)" \\`,
      `  -H "X-VayShield-Signature: sha256=<HMAC_SHA256(secret, ts + '.' + body)>" \\`,
      `  -H "Idempotency-Key: b2b-$(uuidgen)" \\`,
      `  -d '{"borrower_phone_blind_hmac":"${computedBlindHmac ?? "<64-hex-hmac>"}","amount_bucket_tier":"${amountTier}","product_type":"${productType}","shield_duration_hours":${durationHours},"elevated_campaign_watch":false}'`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(cmd);
      toast.success("Đã sao chép lệnh curl mẫu!");
    } catch {
      toast.info("Không tự sao chép được, hãy copy trực tiếp.");
    }
  };

  const specUrl = specSource === "live" ? `${apiBase}/openapi.json` : "/openapi.yaml";

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Code2 className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-bold text-white leading-none">VayShield Developers</p>
              <p className="mt-0.5 text-xs text-slate-400">
                OpenAPI 3.1 Reference &amp; B2B Disbursement Shield Webhook
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/workspace"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-900"
            >
              <ShieldCheck className="size-4 text-emerald-400" aria-hidden="true" />
              Fraud Ops (/workspace)
            </Link>
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-slate-300 hover:bg-slate-900"
            >
              <LayoutDashboard className="size-4" aria-hidden="true" />
              Trang Người vay
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-7xl px-4 py-6 space-y-5">
        <Tabs defaultValue="scalar">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList className="grid h-auto w-full grid-cols-1 gap-1 border border-slate-800 bg-slate-900 p-1 sm:inline-flex sm:w-auto">
              <TabsTrigger
                value="scalar"
                className="min-h-10 whitespace-normal px-3 py-2 text-sm font-bold text-slate-300 data-active:bg-emerald-600 data-active:text-white sm:whitespace-nowrap"
              >
                <BookOpen className="mr-1.5 size-4 shrink-0" aria-hidden="true" />
                Tài liệu OpenAPI Sống (Scalar)
              </TabsTrigger>
              <TabsTrigger
                value="webhook"
                className="min-h-10 whitespace-normal px-3 py-2 text-sm font-bold text-slate-300 data-active:bg-emerald-600 data-active:text-white sm:whitespace-nowrap"
              >
                <Send className="mr-1.5 size-4 shrink-0" aria-hidden="true" />
                Ký &amp; Bắn thử B2B Webhook (HMAC-SHA256)
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center gap-2">
              <Badge variant="outline" className="border-slate-700 font-mono text-xs text-slate-300">
                API: {apiBase}
              </Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSpecSource((s) => (s === "local" ? "live" : "local"))}
                className="border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                Nguồn spec: {specSource === "local" ? "contracts/openapi.yaml (Cục bộ)" : "Live FastAPI /openapi.json"}
              </Button>
            </div>
          </div>

          <TabsContent value="scalar" className="mt-4">
            <ScalarOpenApiViewer specUrl={specUrl} />
          </TabsContent>

          <TabsContent value="webhook" className="mt-4">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Card className="border-slate-800 bg-slate-900 text-slate-100">
                <CardHeader>
                  <Badge className="w-fit bg-emerald-950 text-emerald-300 border border-emerald-700">
                    POST /api/v1/b2b/disbursement-shield
                  </Badge>
                  <CardTitle className="mt-2 text-xl font-bold text-white">
                    Bắn thử Webhook kích hoạt Khiên 24h từ xa
                  </CardTitle>
                  <CardDescription className="text-sm text-slate-400">
                    Tính toán chữ ký <code className="font-mono text-sky-300">HMAC-SHA256</code> và băm blind index SĐT ngay trên trình duyệt bằng WebCrypto (không gửi SĐT thô).
                  </CardDescription>
                </CardHeader>

                <CardContent>
                  <form onSubmit={handleFireWebhook} className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="dev-partner-key" className="text-xs font-bold text-slate-300">
                          X-VayShield-Partner-Key
                        </Label>
                        <Input
                          id="dev-partner-key"
                          value={partnerKey}
                          onChange={(e) => setPartnerKey(e.target.value)}
                          className="h-10 border-slate-700 bg-slate-950 font-mono text-sm text-white"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="dev-partner-secret" className="text-xs font-bold text-slate-300">
                          Partner HMAC Secret
                        </Label>
                        <Input
                          id="dev-partner-secret"
                          type="password"
                          value={partnerSecret}
                          onChange={(e) => setPartnerSecret(e.target.value)}
                          placeholder="Khóa bí mật đối tác..."
                          className="h-10 border-slate-700 bg-slate-950 font-mono text-sm text-white"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        Zero-PII Blind Index (không bao giờ gửi SĐT thô)
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor="dev-phone" className="text-xs text-slate-400">
                            SĐT khách hàng (E.164)
                          </Label>
                          <Input
                            id="dev-phone"
                            value={phoneE164}
                            onChange={(e) => setPhoneE164(e.target.value)}
                            className="h-10 border-slate-700 bg-slate-900 font-mono text-sm text-white"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="dev-pepper" className="text-xs text-slate-400">
                            Shared Pepper (PEPPER_B2B_PHONE)
                          </Label>
                          <Input
                            id="dev-pepper"
                            type="password"
                            value={sharedPepper}
                            onChange={(e) => setSharedPepper(e.target.value)}
                            placeholder="Pepper chia sẻ..."
                            className="h-10 border-slate-700 bg-slate-900 font-mono text-sm text-white"
                          />
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleComputeBlindIndex()}
                        className="h-9 border-slate-700 bg-slate-900 text-xs font-bold text-sky-300 hover:bg-slate-800"
                      >
                        Tính borrower_phone_blind_hmac (64 hex)
                      </Button>
                      {computedBlindHmac && (
                        <p className="font-mono text-[11px] text-emerald-400 break-all">
                          {computedBlindHmac}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-bold text-slate-300">Khoảng giải ngân</Label>
                        <Select
                          value={amountTier}
                          onValueChange={(v) => setAmountTier((v as AmountBucketTier) ?? "TIER_10M_30M")}
                        >
                          <SelectTrigger className="h-10 w-full border-slate-700 bg-slate-950 text-xs text-white">
                            <SelectValue>{amountTier}</SelectValue>
                          </SelectTrigger>
                          <SelectContent className="bg-slate-900 text-slate-100 border-slate-700">
                            {TIER_OPTIONS.map((t) => (
                              <SelectItem key={t} value={t} className="text-xs">
                                {t}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs font-bold text-slate-300">Sản phẩm vay</Label>
                        <Select
                          value={productType}
                          onValueChange={(v) =>
                            setProductType((v as LoanProductType) ?? "CASH_CONSUMER_LOAN")
                          }
                        >
                          <SelectTrigger className="h-10 w-full border-slate-700 bg-slate-950 text-xs text-white">
                            <SelectValue>{productType}</SelectValue>
                          </SelectTrigger>
                          <SelectContent className="bg-slate-900 text-slate-100 border-slate-700">
                            {PRODUCT_OPTIONS.map((p) => (
                              <SelectItem key={p} value={p} className="text-xs">
                                {p}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="dev-hours" className="text-xs font-bold text-slate-300">
                          Thời hạn Khiên (giờ)
                        </Label>
                        <Input
                          id="dev-hours"
                          type="number"
                          min={1}
                          max={72}
                          value={durationHours}
                          onChange={(e) => setDurationHours(Number(e.target.value) || 24)}
                          className="h-10 border-slate-700 bg-slate-950 font-mono text-sm text-white"
                        />
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <Button
                        type="submit"
                        disabled={isSending}
                        className="h-11 flex-1 bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700"
                      >
                        {isSending ? (
                          <>
                            <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                            Đang ký HMAC &amp; gửi...
                          </>
                        ) : (
                          <>
                            <Send className="mr-2 size-4" aria-hidden="true" />
                            Bắn thử Webhook sống
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void copyCurlTemplate()}
                        className="h-11 border-slate-700 bg-slate-950 text-xs font-bold text-slate-200 hover:bg-slate-800"
                      >
                        <Copy className="mr-1.5 size-4" aria-hidden="true" />
                        Copy cURL
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              <Card className="border-slate-800 bg-slate-900 text-slate-100">
                <CardHeader>
                  <CardTitle className="text-lg font-bold text-white">
                    Kết quả phản hồi từ Backend
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-400">
                    Bất biến bảo mật: chữ ký HMAC hằng thời gian + cửa sổ timestamp ±300s + Idempotency-Key 48 giờ.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {webhookResult ? (
                    webhookResult.ok ? (
                      <div className="space-y-3">
                        <Alert className="border-emerald-700 bg-emerald-950/60 text-emerald-100">
                          <ShieldCheck className="size-5 text-emerald-400" aria-hidden="true" />
                          <AlertTitle className="font-bold">202 Accepted — Đã xử lý thành công</AlertTitle>
                          <AlertDescription className="text-xs font-mono text-emerald-200 break-all">
                            Signature: {webhookResult.signatureHeader}
                          </AlertDescription>
                        </Alert>
                        <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-emerald-300">
                          {JSON.stringify(webhookResult.response, null, 2)}
                        </pre>
                      </div>
                    ) : (
                      <Alert className="border-red-800 bg-red-950/60 text-red-100">
                        <AlertTitle className="font-bold">Yêu cầu bị từ chối</AlertTitle>
                        <AlertDescription className="text-sm text-red-200">
                          {webhookResult.error}
                        </AlertDescription>
                      </Alert>
                    )
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/70 p-6 text-sm text-slate-400 space-y-2">
                      <p className="font-semibold text-slate-200">
                        Chưa gửi yêu cầu nào.
                      </p>
                      <p>
                        Điền khóa đối tác &amp; pepper bên trái rồi bấm <strong>Bắn thử Webhook sống</strong> để kiểm chứng độ trễ &lt;70ms và cảnh báo sóng Pre-SIMO trả về.
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
