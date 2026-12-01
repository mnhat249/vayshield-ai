"use client";

import { useState } from "react";
import { NumericFormat } from "react-number-format";
import { toast } from "sonner";
import {
  CheckCircle2,
  EyeOff,
  Lock,
  ShieldCheck,
  Trash2,
  UserX,
  Volume2,
  Wallet,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { deleteMyDeviceData, ensureRegisteredDevice } from "@/lib/api-client";
import { DAILY_WAGE_PRESETS } from "@/lib/microcopy";
import type { ConsentToggles } from "@/lib/sse-types";
import { vndToVietnameseWords } from "@/lib/vnd-words";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

interface OnboardingSheetProps {
  open: boolean;
  onCompleted: () => void;
}

/**
 * Luồng Chào mừng 2 chạm (15 giây) cho người mới mở app lần đầu (File 5 v4.0 §2.1):
 * - Bước 0A: Cam kết "3 Không" + 1 nút chính lớn + nút [Bỏ qua, kiểm tra ngay]
 * - Bước 0B: Chọn ngày công lao động + 3 công tắc đồng thuận Luật 91/2025
 */
export function OnboardingSheet({ open, onCompleted }: OnboardingSheetProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [wage, setWage] = useState<number>(350_000);
  const [consents, setConsents] = useState<ConsentToggles>({
    contract_scan: true,
    shield_monitoring: true,
    family_link: false,
  });
  const [submitting, setSubmitting] = useState(false);

  const completeOnboarding = useVayShieldStore((s) => s.completeOnboarding);

  const finish = async (chosenWage: number, chosenConsents: ConsentToggles) => {
    setSubmitting(true);
    completeOnboarding({ dailyWageVnd: chosenWage, consents: chosenConsents });
    // Đăng ký ẩn danh ECDSA P-256 âm thầm (không chặn người dùng nếu mạng đang chậm)
    ensureRegisteredDevice({
      dailyWageVnd: chosenWage,
      consents: chosenConsents,
    }).catch(() => {
      // Sẽ tự đăng ký lại ngay ở lần gọi API đầu tiên
    });
    setSubmitting(false);
    onCompleted();
  };

  return (
    <Drawer
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          void finish(350_000, consents);
        }
      }}
    >
      <DrawerContent className="mx-auto max-w-xl bg-white text-slate-950">
        <DrawerHeader className="px-6 pt-6 text-left">
          <div className="mb-2 flex items-center justify-between gap-2">
            <Badge className="bg-emerald-100 text-emerald-900 hover:bg-emerald-100 text-sm px-3 py-1">
              {step === 1 ? "Bước 1 / 2 · An tâm dùng ngay" : "Bước 2 / 2 · Tùy chỉnh 10 giây"}
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-slate-600 hover:text-slate-950 text-sm font-medium"
              onClick={() => void finish(350_000, consents)}
            >
              Bỏ qua, kiểm tra ngay
            </Button>
          </div>
          <DrawerTitle className="text-2xl font-bold text-slate-950">
            {step === 1
              ? "Chào bạn đến với VayShield"
              : "Chọn mức ngày công để dễ hình dung tiền lãi"}
          </DrawerTitle>
          <DrawerDescription className="text-base text-slate-700">
            {step === 1
              ? "Trợ lý giúp bạn soi hợp đồng vay trước khi ký và chặn lừa đảo chuyển tiền — không cần tạo tài khoản hay nhập CCCD."
              : "Chúng tôi quy đổi tiền lãi ẩn thành số ngày công lao động thực tế để bạn nhìn là hiểu ngay."}
          </DrawerDescription>
        </DrawerHeader>

        <div className="px-6 py-4 space-y-4 overflow-y-auto max-h-[60dvh]">
          {step === 1 ? (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <p className="text-base font-bold text-emerald-950">
                Cam kết &ldquo;3 Không&rdquo; bảo vệ quyền riêng tư:
              </p>
              <ul className="space-y-3 text-base text-slate-900">
                <li className="flex items-start gap-3">
                  <Lock className="mt-0.5 size-5 shrink-0 text-emerald-800" aria-hidden="true" />
                  <span>
                    <strong>Không đọc hay lưu mã OTP</strong> ngân hàng của bạn.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Wallet className="mt-0.5 size-5 shrink-0 text-emerald-800" aria-hidden="true" />
                  <span>
                    <strong>Không giữ tiền</strong> và không bao giờ yêu cầu bạn chuyển phí.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <EyeOff className="mt-0.5 size-5 shrink-0 text-emerald-800" aria-hidden="true" />
                  <span>
                    <strong>Không báo số tiền vay</strong> cho người thân hay bất kỳ ai.
                  </span>
                </li>
              </ul>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <Label className="text-base font-semibold text-slate-950">
                  Thu nhập 1 ngày công của bạn khoảng bao nhiêu?
                </Label>
                <div className="grid grid-cols-3 gap-2">
                  {DAILY_WAGE_PRESETS.map((preset) => {
                    const selected = wage === preset.value;
                    return (
                      <Button
                        key={preset.value}
                        type="button"
                        variant={selected ? "default" : "outline"}
                        className={
                          selected
                            ? "h-12 bg-slate-950 text-white text-sm font-bold hover:bg-slate-800"
                            : "h-12 border-slate-300 text-slate-900 text-sm font-semibold"
                        }
                        onClick={() => setWage(preset.value)}
                      >
                        {preset.label}
                      </Button>
                    );
                  })}
                </div>
                <p className="text-sm text-slate-600">
                  Đang chọn: <strong>{vndToVietnameseWords(wage)}</strong> / ngày công (có thể đổi lại bất cứ lúc nào).
                </p>
              </div>

              <Separator />

              <div className="space-y-3">
                <p className="text-base font-semibold text-slate-950">
                  Quyền riêng tư (bạn tự chọn từng mục theo Luật 91/2025):
                </p>

                <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3.5">
                  <Label htmlFor="ob-consent-scan" className="flex flex-col items-start gap-0.5 cursor-pointer">
                    <span className="text-base font-semibold text-slate-950">
                      Soi ảnh hợp đồng khi bạn chủ động gửi
                    </span>
                    <span className="text-sm font-normal text-slate-600">
                      Chỉ đọc ảnh bạn chọn, tự xóa thông tin nhạy cảm
                    </span>
                  </Label>
                  <Switch
                    id="ob-consent-scan"
                    checked={consents.contract_scan}
                    onCheckedChange={(checked) =>
                      setConsents((prev) => ({ ...prev, contract_scan: checked }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3.5">
                  <Label htmlFor="ob-consent-shield" className="flex flex-col items-start gap-0.5 cursor-pointer">
                    <span className="text-base font-semibold text-slate-950">
                      Bật Khiên bảo vệ 24 giờ sau khi vay
                    </span>
                    <span className="text-sm font-normal text-slate-600">
                      Giúp nhắc bình tĩnh 15 giây nếu có kẻ xấu gọi điện dụ chuyển tiền
                    </span>
                  </Label>
                  <Switch
                    id="ob-consent-shield"
                    checked={consents.shield_monitoring}
                    onCheckedChange={(checked) =>
                      setConsents((prev) => ({ ...prev, shield_monitoring: checked }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <Label htmlFor="ob-consent-family" className="flex flex-col items-start gap-0.5 cursor-pointer">
                    <span className="text-base font-semibold text-slate-950">
                      Ghép đôi người thân (mặc định Tắt)
                    </span>
                    <span className="text-sm font-normal text-slate-600">
                      Chỉ gửi báo động khẩn khi bạn đồng ý ghép mã 6 ký tự
                    </span>
                  </Label>
                  <Switch
                    id="ob-consent-family"
                    checked={consents.family_link}
                    onCheckedChange={(checked) =>
                      setConsents((prev) => ({ ...prev, family_link: checked }))
                    }
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <DrawerFooter className="px-6 pb-6 pt-2">
          {step === 1 ? (
            <Button
              type="button"
              onClick={() => setStep(2)}
              className="h-14 w-full rounded-xl bg-emerald-700 text-lg font-bold text-white hover:bg-emerald-800"
            >
              <ShieldCheck className="mr-2 size-6" aria-hidden="true" />
              Bắt đầu miễn phí
            </Button>
          ) : (
            <Button
              type="button"
              disabled={submitting}
              onClick={() => void finish(wage, consents)}
              className="h-14 w-full rounded-xl bg-emerald-700 text-lg font-bold text-white hover:bg-emerald-800"
            >
              <CheckCircle2 className="mr-2 size-6" aria-hidden="true" />
              {submitting ? "Đang thiết lập..." : "Xong — Vào kiểm tra vay ngay"}
            </Button>
          )}
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}

interface PrivacySettingsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Ngăn kéo Cài đặt & Quyền riêng tư (Luật 91/2025):
 * - Đổi ngày công lao động
 * - Xem/tắt 3 công tắc đồng thuận & giọng đọc
 * - Hủy liên kết người thân 1 chạm (EC-S01)
 * - Xóa sạch toàn bộ dữ liệu trên máy chủ + máy này (DELETE /api/v1/devices/me, EC-DB21)
 */
export function PrivacySettingsDrawer({ open, onOpenChange }: PrivacySettingsDrawerProps) {
  const dailyWageVnd = useVayShieldStore((s) => s.dailyWageVnd);
  const consents = useVayShieldStore((s) => s.consents);
  const voiceAutoPlay = useVayShieldStore((s) => s.voiceAutoPlay);
  const reduceVoiceForScreenReader = useVayShieldStore((s) => s.reduceVoiceForScreenReader);
  const linkedGuardian = useVayShieldStore((s) => s.linkedGuardian);
  const sandboxMode = useVayShieldStore((s) => s.sandboxMode);

  const setDailyWageVnd = useVayShieldStore((s) => s.setDailyWageVnd);
  const setConsents = useVayShieldStore((s) => s.setConsents);
  const setVoiceAutoPlay = useVayShieldStore((s) => s.setVoiceAutoPlay);
  const setReduceVoiceForScreenReader = useVayShieldStore(
    (s) => s.setReduceVoiceForScreenReader
  );
  const setLinkedGuardian = useVayShieldStore((s) => s.setLinkedGuardian);
  const resetAllLocalData = useVayShieldStore((s) => s.resetAllLocalData);

  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);
  const [isWiping, setIsWiping] = useState(false);

  const handleWipeAll = async () => {
    setIsWiping(true);
    try {
      if (!sandboxMode) {
        await deleteMyDeviceData({ dailyWageVnd, consents }).catch(() => {
          // Nếu thiết bị chưa từng đăng ký trên server, vẫn dọn sạch dữ liệu cục bộ
        });
      }
      resetAllLocalData();
      setConfirmWipeOpen(false);
      onOpenChange(false);
      toast.success("Đã xóa sạch toàn bộ dữ liệu và hủy mọi liên kết người thân.");
    } finally {
      setIsWiping(false);
    }
  };

  return (
    <>
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="mx-auto max-w-xl bg-white text-slate-950">
          <DrawerHeader className="px-6 pt-5 text-left">
            <DrawerTitle className="text-xl font-bold text-slate-950">
              Cài đặt &amp; Quyền riêng tư
            </DrawerTitle>
            <DrawerDescription className="text-base text-slate-700">
              Bạn toàn quyền kiểm soát dữ liệu trên máy này theo Luật Bảo vệ Dữ liệu Cá nhân 91/2025.
            </DrawerDescription>
          </DrawerHeader>

          <div className="px-6 py-4 space-y-5 overflow-y-auto max-h-[65dvh]">
            <div className="space-y-2">
              <Label htmlFor="settings-wage-input" className="text-base font-semibold text-slate-950">
                Thu nhập 1 ngày công (VND)
              </Label>
              <NumericFormat
                id="settings-wage-input"
                customInput={Input}
                value={dailyWageVnd}
                thousandSeparator="."
                decimalSeparator=","
                allowNegative={false}
                decimalScale={0}
                inputMode="numeric"
                className="h-12 text-base font-semibold tabular-nums"
                onValueChange={(vals) => {
                  if (vals.floatValue && vals.floatValue >= 50_000) {
                    setDailyWageVnd(Math.min(10_000_000, Math.round(vals.floatValue)));
                  }
                }}
              />
              <p className="text-sm text-slate-600">
                Bằng chữ: <strong>{vndToVietnameseWords(dailyWageVnd)}</strong>
              </p>
            </div>

            <Separator />

            <div className="space-y-3">
              <p className="text-base font-semibold text-slate-950 flex items-center gap-2">
                <Volume2 className="size-5 text-slate-700" aria-hidden="true" />
                Âm thanh &amp; Hỗ trợ tiếp cận
              </p>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3">
                <Label htmlFor="pref-voice-auto" className="flex flex-col items-start cursor-pointer">
                  <span className="text-base font-medium">Tự động đọc kết quả bằng giọng nói</span>
                  <span className="text-sm font-normal text-slate-600">
                    Đọc to cảnh báo Đỏ/Vàng bằng giọng tiếng Việt
                  </span>
                </Label>
                <Switch
                  id="pref-voice-auto"
                  checked={voiceAutoPlay}
                  onCheckedChange={setVoiceAutoPlay}
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3">
                <Label htmlFor="pref-screen-reader" className="flex flex-col items-start cursor-pointer">
                  <span className="text-base font-medium">Tôi đang dùng TalkBack / VoiceOver</span>
                  <span className="text-sm font-normal text-slate-600">
                    Tắt giọng đọc tự động để không bị đọc chồng hai giọng
                  </span>
                </Label>
                <Switch
                  id="pref-screen-reader"
                  checked={reduceVoiceForScreenReader}
                  onCheckedChange={setReduceVoiceForScreenReader}
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <p className="text-base font-semibold text-slate-950">
                Công tắc đồng thuận dữ liệu
              </p>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3">
                <Label htmlFor="set-scan" className="text-base font-medium cursor-pointer">
                  Soi ảnh hợp đồng vay
                </Label>
                <Switch
                  id="set-scan"
                  checked={consents.contract_scan}
                  onCheckedChange={(checked) =>
                    setConsents({ ...consents, contract_scan: checked })
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3">
                <Label htmlFor="set-shield" className="text-base font-medium cursor-pointer">
                  Khiên bảo vệ 24 giờ sau khi vay
                </Label>
                <Switch
                  id="set-shield"
                  checked={consents.shield_monitoring}
                  onCheckedChange={(checked) =>
                    setConsents({ ...consents, shield_monitoring: checked })
                  }
                />
              </div>
            </div>

            {linkedGuardian && (
              <>
                <Separator />
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2.5">
                  <p className="text-base font-semibold text-amber-950">
                    Đang liên kết người thân: {linkedGuardian.guardianAlias}
                  </p>
                  <p className="text-sm text-amber-900">
                    Nếu bạn muốn dừng chia sẻ cảnh báo khẩn cấp, bấm hủy liên kết ngay bên dưới.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 w-full border-red-300 bg-white text-red-700 font-semibold hover:bg-red-50"
                    onClick={() => {
                      setLinkedGuardian(null);
                      setConsents({ ...consents, family_link: false });
                      toast.success("Đã hủy liên kết người thân trên thiết bị này.");
                    }}
                  >
                    <UserX className="mr-2 size-5" aria-hidden="true" />
                    Hủy liên kết người thân ngay
                  </Button>
                </div>
              </>
            )}

            <Separator />

            <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 space-y-2">
              <p className="text-base font-semibold text-red-950">
                Xóa toàn bộ dữ liệu của tôi
              </p>
              <p className="text-sm text-red-900">
                Xóa khóa ẩn danh, hủy mọi liên kết người thân và xóa lịch sử kiểm tra ngay lập tức.
              </p>
              <Button
                type="button"
                variant="destructive"
                className="h-12 w-full bg-red-700 text-white text-base font-bold hover:bg-red-800"
                onClick={() => setConfirmWipeOpen(true)}
              >
                <Trash2 className="mr-2 size-5" aria-hidden="true" />
                Xóa toàn bộ dữ liệu của tôi
              </Button>
            </div>
          </div>

          <DrawerFooter className="px-6 pb-5 pt-2">
            <Button
              type="button"
              variant="outline"
              className="h-12 w-full text-base font-semibold"
              onClick={() => onOpenChange(false)}
            >
              Đóng
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      <AlertDialog open={confirmWipeOpen} onOpenChange={setConfirmWipeOpen}>
        <AlertDialogContent className="bg-white text-slate-950 max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-bold text-red-900">
              Xác nhận xóa toàn bộ dữ liệu?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base text-slate-700">
              Hành động này sẽ xóa vĩnh viễn khóa thiết bị ẩn danh, hủy liên kết với người thân và đưa ứng dụng về trạng thái ban đầu.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-12 text-base font-semibold">
              Giữ lại dữ liệu
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isWiping}
              onClick={() => void handleWipeAll()}
              className="h-12 bg-red-700 text-white text-base font-bold hover:bg-red-800"
            >
              {isWiping ? "Đang xóa..." : "Xóa vĩnh viễn ngay"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
