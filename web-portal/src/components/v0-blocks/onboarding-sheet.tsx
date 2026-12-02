"use client";

import { useState } from "react";
import { NumericFormat } from "react-number-format";
import { toast } from "sonner";
import { Trash, UserMinus } from "@phosphor-icons/react";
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
 * Chào mừng 2 bước cho người mới mở app:
 * - Bước 1: cam kết "3 Không" + nút "Bỏ qua, kiểm tra ngay"
 * - Bước 2: chọn ngày công + 3 công tắc đồng thuận (Luật 91/2025)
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
      <DrawerContent className="mx-auto max-w-xl">
        <DrawerHeader className="px-6 pt-6 text-left">
          <div className="mb-2 flex items-center justify-between gap-2">
            <Badge variant="secondary">
              {step === 1 ? "Bước 1 / 2" : "Bước 2 / 2"}
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void finish(350_000, consents)}
            >
              Bỏ qua, kiểm tra ngay
            </Button>
          </div>
          <DrawerTitle className="type-title text-foreground">
            {step === 1
              ? "Chào bạn đến với VayShield"
              : "Chọn mức ngày công của bạn"}
          </DrawerTitle>
          <DrawerDescription className="text-base text-muted-foreground">
            {step === 1
              ? "Trợ lý giúp bạn soi hợp đồng vay trước khi ký và chặn lừa đảo chuyển tiền — không cần tạo tài khoản hay nhập CCCD."
              : "Chúng tôi đổi tiền lãi ẩn ra số ngày công để bạn dễ hình dung."}
          </DrawerDescription>
        </DrawerHeader>

        <div className="px-6 py-4 space-y-4 overflow-y-auto max-h-[60dvh]">
          {step === 1 ? (
            <div className="space-y-3">
              <p className="type-heading text-foreground">
                Cam kết &ldquo;3 Không&rdquo; về quyền riêng tư
              </p>
              <ul className="divide-y text-base text-foreground">
                <li className="py-3 first:pt-0">
                  <strong className="font-semibold">Không đọc hay lưu mã OTP</strong> ngân hàng của bạn.
                </li>
                <li className="py-3">
                  <strong className="font-semibold">Không giữ tiền</strong> và không bao giờ yêu cầu bạn chuyển phí.
                </li>
                <li className="py-3 last:pb-0">
                  <strong className="font-semibold">Không báo số tiền vay</strong> cho người thân hay bất kỳ ai.
                </li>
              </ul>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <Label className="type-heading text-foreground">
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
                        className="h-11"
                        onClick={() => setWage(preset.value)}
                      >
                        {preset.label}
                      </Button>
                    );
                  })}
                </div>
                <p className="text-sm text-muted-foreground">
                  Đang chọn: <strong>{vndToVietnameseWords(wage)}</strong> / ngày công (có thể đổi lại bất cứ lúc nào).
                </p>
              </div>

              <Separator />

              <div className="space-y-2">
                <p className="type-heading text-foreground">
                  Quyền riêng tư (bạn tự chọn từng mục, theo Luật 91/2025)
                </p>
                <div className="divide-y">

                <div className="flex items-center justify-between gap-4 py-3">
                  <Label htmlFor="ob-consent-scan" className="flex flex-col items-start gap-0.5 cursor-pointer">
                    <span className="text-base font-medium text-foreground">
                      Soi ảnh hợp đồng khi bạn chủ động gửi
                    </span>
                    <span className="text-sm font-normal text-muted-foreground">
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

                <div className="flex items-center justify-between gap-4 py-3">
                  <Label htmlFor="ob-consent-shield" className="flex flex-col items-start gap-0.5 cursor-pointer">
                    <span className="text-base font-medium text-foreground">
                      Bật Khiên bảo vệ 24 giờ sau khi vay
                    </span>
                    <span className="text-sm font-normal text-muted-foreground">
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

                <div className="flex items-center justify-between gap-4 py-3">
                  <Label htmlFor="ob-consent-family" className="flex flex-col items-start gap-0.5 cursor-pointer">
                    <span className="text-base font-medium text-foreground">
                      Ghép đôi người thân (mặc định tắt)
                    </span>
                    <span className="text-sm font-normal text-muted-foreground">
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
            </div>
          )}
        </div>

        <DrawerFooter className="px-6 pb-6 pt-2">
          {step === 1 ? (
            <Button type="button" size="lg" onClick={() => setStep(2)} className="w-full">
              Bắt đầu
            </Button>
          ) : (
            <Button
              type="button"
              size="lg"
              disabled={submitting}
              onClick={() => void finish(wage, consents)}
              className="w-full"
            >
              {submitting ? "Đang thiết lập..." : "Xong, vào kiểm tra vay"}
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
 * Ngăn kéo cài đặt và quyền riêng tư (Luật 91/2025):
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
        <DrawerContent className="mx-auto max-w-xl">
          <DrawerHeader className="px-6 pt-5 text-left">
            <DrawerTitle className="type-title text-foreground">
              Cài đặt và quyền riêng tư
            </DrawerTitle>
            <DrawerDescription className="text-base text-muted-foreground">
              Bạn toàn quyền kiểm soát dữ liệu trên máy này theo Luật Bảo vệ Dữ liệu Cá nhân 91/2025.
            </DrawerDescription>
          </DrawerHeader>

          <div className="px-6 py-4 space-y-5 overflow-y-auto max-h-[65dvh]">
            <div className="space-y-2">
              <Label htmlFor="settings-wage-input" className="type-heading text-foreground">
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
                className="h-11 text-base tabular-nums"
                onValueChange={(vals) => {
                  if (vals.floatValue && vals.floatValue >= 50_000) {
                    setDailyWageVnd(Math.min(10_000_000, Math.round(vals.floatValue)));
                  }
                }}
              />
              <p className="text-sm text-muted-foreground">
                Bằng chữ: <strong>{vndToVietnameseWords(dailyWageVnd)}</strong>
              </p>
            </div>

            <Separator />

            <div className="space-y-1">
              <p className="type-heading text-foreground">Âm thanh và hỗ trợ tiếp cận</p>
              <div className="divide-y">
              <div className="flex items-center justify-between gap-4 py-3">
                <Label htmlFor="pref-voice-auto" className="flex flex-col items-start cursor-pointer">
                  <span className="text-base font-medium text-foreground">Tự động đọc kết quả bằng giọng nói</span>
                  <span className="text-sm font-normal text-muted-foreground">
                    Đọc to cảnh báo Đỏ/Vàng bằng giọng tiếng Việt
                  </span>
                </Label>
                <Switch
                  id="pref-voice-auto"
                  checked={voiceAutoPlay}
                  onCheckedChange={setVoiceAutoPlay}
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <Label htmlFor="pref-screen-reader" className="flex flex-col items-start cursor-pointer">
                  <span className="text-base font-medium text-foreground">Tôi đang dùng TalkBack / VoiceOver</span>
                  <span className="text-sm font-normal text-muted-foreground">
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
            </div>

            <Separator />

            <div className="space-y-1">
              <p className="type-heading text-foreground">Đồng thuận dữ liệu</p>
              <div className="divide-y">
              <div className="flex items-center justify-between gap-4 py-3">
                <Label htmlFor="set-scan" className="cursor-pointer text-base font-medium text-foreground">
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
              <div className="flex items-center justify-between gap-4 py-3">
                <Label htmlFor="set-shield" className="cursor-pointer text-base font-medium text-foreground">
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
            </div>

            {linkedGuardian && (
              <>
                <Separator />
                <div className="space-y-2">
                  <p className="type-heading text-foreground">
                    Đang liên kết người thân: {linkedGuardian.guardianAlias}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Muốn dừng chia sẻ cảnh báo khẩn cấp, hãy hủy liên kết bên dưới.
                  </p>
                  <Button
                    type="button"
                    variant="danger-soft"
                    size="lg"
                    className="w-full"
                    onClick={() => {
                      setLinkedGuardian(null);
                      setConsents({ ...consents, family_link: false });
                      toast.success("Đã hủy liên kết người thân trên thiết bị này.");
                    }}
                  >
                    <UserMinus size={20} aria-hidden="true" />
                    Hủy liên kết người thân
                  </Button>
                </div>
              </>
            )}

            <Separator />

            <div className="space-y-2">
              <p className="type-heading text-foreground">Xóa toàn bộ dữ liệu của tôi</p>
              <p className="text-sm text-muted-foreground">
                Xóa khóa ẩn danh, hủy mọi liên kết người thân và xóa lịch sử kiểm tra ngay lập tức.
              </p>
              <Button
                type="button"
                variant="destructive"
                size="lg"
                className="w-full"
                onClick={() => setConfirmWipeOpen(true)}
              >
                <Trash size={20} aria-hidden="true" />
                Xóa toàn bộ dữ liệu của tôi
              </Button>
            </div>
          </div>

          <DrawerFooter className="px-6 pb-5 pt-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full"
              onClick={() => onOpenChange(false)}
            >
              Đóng
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      <AlertDialog open={confirmWipeOpen} onOpenChange={setConfirmWipeOpen}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="type-title text-foreground">
              Xác nhận xóa toàn bộ dữ liệu?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base text-muted-foreground">
              Hành động này sẽ xóa vĩnh viễn khóa thiết bị ẩn danh, hủy liên kết với người thân và đưa ứng dụng về trạng thái ban đầu.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 text-base">
              Giữ lại dữ liệu
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isWiping}
              onClick={() => void handleWipeAll()}
              className="h-11 bg-destructive text-base text-white hover:bg-destructive/90"
            >
              {isWiping ? "Đang xóa..." : "Xóa vĩnh viễn"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
