import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CampaignClustersTable } from "@/components/v0-blocks/campaign-clusters-table";
import { buildMuleGraphLayout } from "@/components/v0-blocks/mule-network-flow";
import { SimoCopilotSheet } from "@/components/v0-blocks/simo-copilot-sheet";
import {
  computeHmacSha256Hex,
  OFFLINE_SIMULATED_CLUSTERS,
} from "@/lib/ops-api";
import type { OpsThreatSignalEvent, SimoDossier } from "@/lib/sse-types";

describe("B2B HMAC-SHA256 (khớp backend partner_hmac.py)", () => {
  it("tính đúng chuỗi hex 64 ký tự chuẩn RFC HMAC-SHA256", async () => {
    // Vector kiểm chuẩn HMAC-SHA256("key", "The quick brown fox jumps over the lazy dog")
    const digest = await computeHmacSha256Hex(
      "key",
      "The quick brown fox jumps over the lazy dog"
    );
    expect(digest).toBe(
      "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8"
    );
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("MuleNetworkFlow layout (@xyflow/react + @dagrejs/dagre)", () => {
  it("bố trí tự động 3 cụm mẫu và tự nảy thêm nút mới từ SSE live feed", () => {
    const liveSignal: OpsThreatSignalEvent = {
      signal_id: "sig-live-01",
      kind: "QUORUM_REACHED",
      cluster_id: OFFLINE_SIMULATED_CLUSTERS[0].cluster_id,
      mule_node_id: "01945000-9999-7100-8000-000000000999",
      bank_bin: "970436",
      masked_account_display: "970436-****9999",
      severity_level: "CRITICAL_WAVE",
      occurred_at: "2026-12-01T09:00:00Z",
      summary_vi: "Phát hiện tài khoản mồi mới đạt ngưỡng Quorum SIMO",
    };

    const { nodes, edges } = buildMuleGraphLayout(
      [...OFFLINE_SIMULATED_CLUSTERS],
      [liveSignal],
      null
    );

    // 3 cluster hubs + 6 seed mule nodes + 1 live SSE node = 10 nodes
    expect(nodes).toHaveLength(10);
    // Mọi tọa độ do dagre tính đều là số hữu hạn
    for (const node of nodes) {
      expect(Number.isFinite(node.position.x)).toBe(true);
      expect(Number.isFinite(node.position.y)).toBe(true);
    }
    expect(nodes.some((n) => n.id === liveSignal.mule_node_id)).toBe(true);
    expect(edges.some((e) => e.id === `live-edge:${liveSignal.signal_id}`)).toBe(true);
  });
});

describe("CampaignClustersTable (@tanstack/react-table, EC-OPS16)", () => {
  it("hiển thị nhãn [Dữ liệu Mô phỏng Thực tiễn], lọc theo mức độ và mở được node", () => {
    const onSelect = vi.fn();
    render(
      <CampaignClustersTable
        clusters={[...OFFLINE_SIMULATED_CLUSTERS]}
        onSelectMuleNode={onSelect}
      />
    );

    expect(screen.getAllByText("[Dữ liệu Mô phỏng Thực tiễn]")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "CRITICAL_WAVE" }));
    expect(screen.getByText(/Home Credit Việt Nam/i)).toBeInTheDocument();
    expect(screen.queryByText(/HD SAISON/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /970436-\*\*\*\*8812/i }));
    expect(onSelect).toHaveBeenCalledWith(OFFLINE_SIMULATED_CLUSTERS[0].nodes[0].node_id);
  });
});

describe("SimoCopilotSheet (Hồ sơ SIMO & Duyệt bản tin cảnh báo)", () => {
  it("hiển thị hồ sơ SIMO, cho phép mở niêm phong và duyệt bản tin cảnh báo", () => {
    const onUnseal = vi.fn().mockResolvedValue(undefined);
    const dossier: SimoDossier = {
      dossier_id: "dos-1",
      mule_node_id: "node-1",
      bank_bin: "SANDBOX",
      masked_account_display: "970436-****8812",
      account_holder_masked: null,
      unsealed_account_number: null,
      simo_dossier_status: "QUORUM_REACHED",
      distinct_device_quorum: 7,
      cluster_label: "Chiến dịch giả mạo thu phí trước",
      evidence: [
        {
          channel: "VIETQR_CRYPTO_DECODED",
          reported_at: "2026-12-01T08:30:00Z",
          masked_snippet_vi: "Mã VietQR giải mã được từ ảnh người dùng gửi.",
        },
      ],
      advisory_draft_vi: "Cảnh báo khách hàng không chuyển phí giải ngân trước.",
      generated_at: "2026-12-01T08:35:00Z",
      audit_chain_entry_hash: null,
    };

    render(
      <SimoCopilotSheet
        open={true}
        onOpenChange={vi.fn()}
        dossier={dossier}
        isLoading={false}
        isUnsealing={false}
        errorMessage={null}
        onRequestUnseal={onUnseal}
      />
    );

    expect(screen.getByText("970436-****8812")).toBeInTheDocument();
    expect(screen.getByText(/7 máy độc lập/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Mở niêm phong STK/i }));
    expect(onUnseal).toHaveBeenCalledWith("node-1");

    fireEvent.click(screen.getByRole("button", { name: /Duyệt mẫu cảnh báo khách hàng/i }));
    expect(screen.getByText(/Đã duyệt phát hành mẫu cảnh báo/i)).toBeInTheDocument();
  });
});
