"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type {
  AudioCallState,
  ConsentToggles,
  HsmState,
  RescueCardDeliveredPayload,
} from "@/lib/sse-types";

export interface LinkedGuardianSummary {
  linkId: string;
  guardianAlias: string;
  borrowerDisplayLabel: string;
  pairingCode: string;
  qrPayload: string;
  expiresAt: string;
  confirmed: boolean;
}

export interface GuardianSessionState {
  linkId: string;
  guardianAlias: string;
  borrowerDisplayLabel: string | null;
  token: string;
  expiresAt: string;
}

export interface InterceptionContext {
  open: boolean;
  sessionId: string | null;
  audioCallState: AudioCallState;
  screenShareDetected: boolean;
  reasonHeadline: string;
}

interface VayShieldStoreState {
  // --- Trạng thái onboarding & cài đặt người vay (Luật 91/2025) ---
  onboardingCompleted: boolean;
  dailyWageVnd: number;
  consents: ConsentToggles;
  voiceAutoPlay: boolean;
  reduceVoiceForScreenReader: boolean;

  // --- Trạng thái Trạm 3 (Khiên 24h & Gia đình) ---
  shieldSessionId: string | null;
  shieldExpiresAt: string | null;
  hsmState: HsmState;
  linkedGuardian: LinkedGuardianSummary | null;
  incomingRescueCard: RescueCardDeliveredPayload | null;
  interception: InterceptionContext;

  // --- Trạng thái phiên người thân (/guardian) ---
  guardianSession: GuardianSessionState | null;

  // --- Trạng thái Sandbox Mode (cô lập hoàn toàn khỏi Live) ---
  sandboxMode: boolean;
  sandboxToken: string | null;
  sandboxNamespace: string | null;
  sandboxTier: "PUBLIC" | "JUDGE_VIP" | null;
  sandboxDrawerOpen: boolean;
  sandboxStepDone: { step1: boolean; step2: boolean; step3: boolean };

  // --- Actions ---
  completeOnboarding: (prefs: { dailyWageVnd: number; consents: ConsentToggles }) => void;
  setDailyWageVnd: (wage: number) => void;
  setConsents: (consents: ConsentToggles) => void;
  setVoiceAutoPlay: (enabled: boolean) => void;
  setReduceVoiceForScreenReader: (enabled: boolean) => void;

  setShieldArmed: (params: {
    sessionId: string;
    expiresAt: string;
    hsmState: HsmState;
  }) => void;
  setHsmState: (state: HsmState) => void;
  setLinkedGuardian: (summary: LinkedGuardianSummary | null) => void;
  setIncomingRescueCard: (card: RescueCardDeliveredPayload | null) => void;
  openInterception: (ctx: Partial<InterceptionContext>) => void;
  closeInterception: () => void;

  setGuardianSession: (session: GuardianSessionState | null) => void;

  activateSandbox: (params: {
    token: string;
    namespace: string;
    tier: "PUBLIC" | "JUDGE_VIP";
  }) => void;
  deactivateSandbox: () => void;
  setSandboxDrawerOpen: (open: boolean) => void;
  markSandboxStep: (step: "step1" | "step2" | "step3") => void;

  resetAllLocalData: () => void;
}

const DEFAULT_CONSENTS: ConsentToggles = {
  contract_scan: true,
  shield_monitoring: true,
  family_link: false,
};

const CLOSED_INTERCEPTION: InterceptionContext = {
  open: false,
  sessionId: null,
  audioCallState: "NONE",
  screenShareDetected: false,
  reasonHeadline: "Phát hiện giao dịch bất thường ngay sau khi nhận giải ngân",
};

export const useVayShieldStore = create<VayShieldStoreState>()(
  persist(
    (set) => ({
      onboardingCompleted: false,
      dailyWageVnd: 350_000,
      consents: DEFAULT_CONSENTS,
      voiceAutoPlay: true,
      reduceVoiceForScreenReader: false,

      shieldSessionId: null,
      shieldExpiresAt: null,
      hsmState: "S0_IDLE",
      linkedGuardian: null,
      incomingRescueCard: null,
      interception: CLOSED_INTERCEPTION,

      guardianSession: null,

      sandboxMode: false,
      sandboxToken: null,
      sandboxNamespace: null,
      sandboxTier: null,
      sandboxDrawerOpen: false,
      sandboxStepDone: { step1: false, step2: false, step3: false },

      completeOnboarding: ({ dailyWageVnd, consents }) =>
        set({ onboardingCompleted: true, dailyWageVnd, consents }),
      setDailyWageVnd: (dailyWageVnd) => set({ dailyWageVnd }),
      setConsents: (consents) => set({ consents }),
      setVoiceAutoPlay: (voiceAutoPlay) => set({ voiceAutoPlay }),
      setReduceVoiceForScreenReader: (reduceVoiceForScreenReader) =>
        set({ reduceVoiceForScreenReader }),

      setShieldArmed: ({ sessionId, expiresAt, hsmState }) =>
        set({
          shieldSessionId: sessionId,
          shieldExpiresAt: expiresAt,
          hsmState,
        }),
      setHsmState: (hsmState) => set({ hsmState }),
      setLinkedGuardian: (linkedGuardian) => set({ linkedGuardian }),
      setIncomingRescueCard: (incomingRescueCard) => set({ incomingRescueCard }),
      openInterception: (ctx) =>
        set((state) => ({
          interception: {
            ...state.interception,
            ...ctx,
            open: true,
          },
        })),
      closeInterception: () => set({ interception: CLOSED_INTERCEPTION }),

      setGuardianSession: (guardianSession) => set({ guardianSession }),

      activateSandbox: ({ token, namespace, tier }) =>
        set({
          sandboxMode: true,
          sandboxToken: token,
          sandboxNamespace: namespace,
          sandboxTier: tier,
          sandboxDrawerOpen: true,
          onboardingCompleted: true,
        }),
      deactivateSandbox: () =>
        set({
          sandboxMode: false,
          sandboxToken: null,
          sandboxNamespace: null,
          sandboxTier: null,
          sandboxDrawerOpen: false,
          sandboxStepDone: { step1: false, step2: false, step3: false },
          interception: CLOSED_INTERCEPTION,
        }),
      setSandboxDrawerOpen: (sandboxDrawerOpen) => set({ sandboxDrawerOpen }),
      markSandboxStep: (step) =>
        set((state) => ({
          sandboxStepDone: { ...state.sandboxStepDone, [step]: true },
        })),

      resetAllLocalData: () =>
        set({
          onboardingCompleted: false,
          dailyWageVnd: 350_000,
          consents: DEFAULT_CONSENTS,
          shieldSessionId: null,
          shieldExpiresAt: null,
          hsmState: "S0_IDLE",
          linkedGuardian: null,
          incomingRescueCard: null,
          interception: CLOSED_INTERCEPTION,
        }),
    }),
    {
      name: "vayshield-portal-v1",
      storage: createJSONStorage(() => localStorage),
      // Không lưu phiên Sandbox tạm hay trạng thái modal khóa khi tải lại trang
      partialize: (state) => ({
        onboardingCompleted: state.onboardingCompleted,
        dailyWageVnd: state.dailyWageVnd,
        consents: state.consents,
        voiceAutoPlay: state.voiceAutoPlay,
        reduceVoiceForScreenReader: state.reduceVoiceForScreenReader,
        shieldSessionId: state.shieldSessionId,
        shieldExpiresAt: state.shieldExpiresAt,
        hsmState: state.hsmState,
        linkedGuardian: state.linkedGuardian,
        guardianSession: state.guardianSession,
      }),
    }
  )
);
