"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type {
  MuleCluster,
  OpsThreatSignalEvent,
  SimoDossier,
} from "@/lib/sse-types";

interface OpsAuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
  roles: string[];
  isJudge: boolean;
}

interface OpsStoreState {
  session: OpsAuthSession | null;
  offlinePreviewMode: boolean;
  clusters: MuleCluster[];
  liveSignals: OpsThreatSignalEvent[];
  selectedNodeId: string | null;
  activeDossier: SimoDossier | null;
  approvedAdvisories: Record<string, string>;

  setSession: (session: OpsAuthSession | null) => void;
  setOfflinePreviewMode: (enabled: boolean) => void;
  setClusters: (clusters: MuleCluster[]) => void;
  pushLiveSignal: (signal: OpsThreatSignalEvent) => void;
  setSelectedNodeId: (nodeId: string | null) => void;
  setActiveDossier: (dossier: SimoDossier | null) => void;
  approveAdvisory: (dossierId: string, text: string) => void;
  logout: () => void;
}

export const useOpsStore = create<OpsStoreState>()(
  persist(
    (set) => ({
      session: null,
      offlinePreviewMode: false,
      clusters: [],
      liveSignals: [],
      selectedNodeId: null,
      activeDossier: null,
      approvedAdvisories: {},

      setSession: (session) => set({ session, offlinePreviewMode: false }),
      setOfflinePreviewMode: (offlinePreviewMode) => set({ offlinePreviewMode }),
      setClusters: (clusters) => set({ clusters }),
      pushLiveSignal: (signal) =>
        set((state) => {
          if (state.liveSignals.some((s) => s.signal_id === signal.signal_id)) {
            return state;
          }
          return {
            liveSignals: [signal, ...state.liveSignals].slice(0, 50),
          };
        }),
      setSelectedNodeId: (selectedNodeId) => set({ selectedNodeId }),
      setActiveDossier: (activeDossier) => set({ activeDossier }),
      approveAdvisory: (dossierId, text) =>
        set((state) => ({
          approvedAdvisories: { ...state.approvedAdvisories, [dossierId]: text },
        })),
      logout: () =>
        set({
          session: null,
          offlinePreviewMode: false,
          clusters: [],
          liveSignals: [],
          selectedNodeId: null,
          activeDossier: null,
        }),
    }),
    {
      name: "vayshield-ops-v1",
      storage: createJSONStorage(() => sessionStorage),
      // Chỉ giữ JWT phiên làm việc trong sessionStorage của tab, không lưu vĩnh viễn
      partialize: (state) => ({
        session: state.session,
        approvedAdvisories: state.approvedAdvisories,
      }),
    }
  )
);
