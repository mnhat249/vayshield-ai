"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { toast } from "sonner";
import { Copy, PaperPlaneTilt, SpinnerGap } from "@phosphor-icons/react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
    loading: () => <Skeleton className="h-[680px] w-full rounded-lg" />,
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

  const labelCls = "text-xs font-medium text-muted-foreground";
  const monoInput = "font-mono text-sm";

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="min-w-0">
            <p className="font-semibold leading-none">VayShield Developers</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              Tài liệu OpenAPI và webhook Khiên 24h cho ngân hàng
            </p>
          </div>

          <nav className="flex items-center gap-1" aria-label="Điều hướng">
            <Link href="/workspace" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Fraud Ops
            </Link>
            <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Trang người vay
            </Link>
          </nav>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <Tabs defaultValue="scalar">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList className="h-auto w-full sm:w-auto">
              <TabsTrigger value="scalar" className="min-h-9 px-3 text-sm">
                Tài liệu OpenAPI
              </TabsTrigger>
              <TabsTrigger value="webhook" className="min-h-9 px-3 text-sm">
                Gửi thử webhook
              </TabsTrigger>
            </TabsList>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono">
                API: {apiBase}
              </Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSpecSource((s) => (s === "local" ? "live" : "local"))}
              >
                Nguồn spec: {specSource === "local" ? "contracts/openapi.yaml (cục bộ)" : "FastAPI /openapi.json (trực tiếp)"}
              </Button>
            </div>
          </div>

          <TabsContent value="scalar" className="mt-4">
            <ScalarOpenApiViewer specUrl={specUrl} />
          </TabsContent>

          <TabsContent value="webhook" className="mt-4">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[200px_minmax(0,1fr)]">
              <nav aria-label="Trong trang" className="hidden lg:block">
                <ul className="sticky top-20 space-y-2 text-sm text-muted-foreground">
                  <li>
                    <a href="#dev-send" className="hover:text-foreground">
                      Gửi webhook
                    </a>
                  </li>
                  <li>
                    <a href="#dev-blind" className="hover:text-foreground">
                      Blind index số điện thoại
                    </a>
                  </li>
                  <li>
                    <a href="#dev-result" className="hover:text-foreground">
                      Kết quả phản hồi
                    </a>
                  </li>
                </ul>
              </nav>

              <div className="max-w-3xl space-y-10">
                <section id="dev-send" className="space-y-4">
                  <div className="space-y-2">
                    <h2 className="type-title">Gửi webhook kích hoạt Khiên 24h</h2>
                    <p className="font-mono text-sm text-muted-foreground">
                      POST /api/v1/b2b/disbursement-shield
                    </p>
                    <p className="max-w-prose text-sm text-muted-foreground">
                      Chữ ký <code className="rounded-md bg-muted px-1 font-mono">HMAC-SHA256</code> và blind index số điện thoại được tính ngay trên trình duyệt, không gửi số điện thoại thô.
                    </p>
                  </div>

                  <form onSubmit={handleFireWebhook} className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="dev-partner-key" className={labelCls}>
                          X-VayShield-Partner-Key
                        </Label>
                        <Input
                          id="dev-partner-key"
                          value={partnerKey}
                          onChange={(e) => setPartnerKey(e.target.value)}
                          className={monoInput}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="dev-partner-secret" className={labelCls}>
                          Partner HMAC Secret
                        </Label>
                        <Input
                          id="dev-partner-secret"
                          type="password"
                          value={partnerSecret}
                          onChange={(e) => setPartnerSecret(e.target.value)}
                          placeholder="Khóa bí mật của đối tác"
                          className={monoInput}
                        />
                      </div>
                    </div>

                    <div id="dev-blind" className="space-y-3 border-t pt-4">
                      <h3 className="type-heading">Blind index số điện thoại</h3>
                      <p className="text-sm text-muted-foreground">
                        Băm số điện thoại với pepper chia sẻ để không bao giờ gửi số thô.
                      </p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="dev-phone" className={labelCls}>
                            SĐT khách hàng (E.164)
                          </Label>
                          <Input
                            id="dev-phone"
                            value={phoneE164}
                            onChange={(e) => setPhoneE164(e.target.value)}
                            className={monoInput}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="dev-pepper" className={labelCls}>
                            Pepper chia sẻ (PEPPER_B2B_PHONE)
                          </Label>
                          <Input
                            id="dev-pepper"
                            type="password"
                            value={sharedPepper}
                            onChange={(e) => setSharedPepper(e.target.value)}
                            placeholder="Pepper chia sẻ"
                            className={monoInput}
                          />
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleComputeBlindIndex()}
                      >
                        Tính borrower_phone_blind_hmac
                      </Button>
                      {computedBlindHmac && (
                        <p className="break-all rounded-md border bg-muted p-3 font-mono text-xs">
                          {computedBlindHmac}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label className={labelCls}>Khoảng giải ngân</Label>
                        <Select
                          value={amountTier}
                          onValueChange={(v) => setAmountTier((v as AmountBucketTier) ?? "TIER_10M_30M")}
                        >
                          <SelectTrigger className="h-10 w-full text-sm">
                            <SelectValue>{amountTier}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {TIER_OPTIONS.map((t) => (
                              <SelectItem key={t} value={t} className="text-sm">
                                {t}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className={labelCls}>Sản phẩm vay</Label>
                        <Select
                          value={productType}
                          onValueChange={(v) =>
                            setProductType((v as LoanProductType) ?? "CASH_CONSUMER_LOAN")
                          }
                        >
                          <SelectTrigger className="h-10 w-full text-sm">
                            <SelectValue>{productType}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {PRODUCT_OPTIONS.map((p) => (
                              <SelectItem key={p} value={p} className="text-sm">
                                {p}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="dev-hours" className={labelCls}>
                          Thời hạn Khiên (giờ)
                        </Label>
                        <Input
                          id="dev-hours"
                          type="number"
                          min={1}
                          max={72}
                          value={durationHours}
                          onChange={(e) => setDurationHours(Number(e.target.value) || 24)}
                          className={monoInput}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button type="submit" size="lg" disabled={isSending} className="sm:flex-1">
                        {isSending ? (
                          <>
                            <SpinnerGap size={16} className="animate-spin" aria-hidden="true" />
                            Đang ký và gửi...
                          </>
                        ) : (
                          <>
                            <PaperPlaneTilt size={16} aria-hidden="true" />
                            Gửi webhook thử
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="lg"
                        variant="outline"
                        onClick={() => void copyCurlTemplate()}
                      >
                        <Copy size={16} aria-hidden="true" />
                        Sao chép cURL
                      </Button>
                    </div>
                  </form>
                </section>

                <section id="dev-result" className="space-y-3">
                  <h2 className="type-title">Kết quả phản hồi</h2>
                  <p className="max-w-prose text-sm text-muted-foreground">
                    Chữ ký HMAC so sánh hằng thời gian, cửa sổ timestamp ±300 giây, Idempotency-Key giữ 48 giờ.
                  </p>
                  <Card>
                    <CardContent className="space-y-3">
                      {webhookResult ? (
                        webhookResult.ok ? (
                          <div className="space-y-3">
                            <Alert variant="safe">
                              <AlertTitle>202 Accepted — đã xử lý</AlertTitle>
                              <AlertDescription className="break-all font-mono text-xs">
                                Signature: {webhookResult.signatureHeader}
                              </AlertDescription>
                            </Alert>
                            <pre className="overflow-x-auto rounded-md border bg-muted p-3 font-mono text-sm">
                              {JSON.stringify(webhookResult.response, null, 2)}
                            </pre>
                          </div>
                        ) : (
                          <Alert variant="danger">
                            <AlertTitle>Yêu cầu bị từ chối</AlertTitle>
                            <AlertDescription>{webhookResult.error}</AlertDescription>
                          </Alert>
                        )
                      ) : (
                        <div className="space-y-1 text-sm text-muted-foreground">
                          <p className="font-medium text-foreground">Chưa gửi yêu cầu nào.</p>
                          <p>
                            Điền khóa đối tác và pepper ở trên, rồi bấm <strong>Gửi webhook thử</strong> để xem phản hồi.
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </section>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
