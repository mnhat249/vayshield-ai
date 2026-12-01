"use client";

import { useMemo } from "react";
import dagre from "@dagrejs/dagre";
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { MuleCluster, OpsThreatSignalEvent, SeverityLevel } from "@/lib/sse-types";

interface MuleNetworkFlowProps {
  clusters: MuleCluster[];
  liveSignals: OpsThreatSignalEvent[];
  selectedNodeId: string | null;
  onSelectMuleNode: (nodeId: string) => void;
}

const NODE_WIDTH = 240;
const NODE_HEIGHT = 76;

function severityColor(level: SeverityLevel): { border: string; bg: string; badge: string } {
  switch (level) {
    case "CRITICAL_WAVE":
      return { border: "#ef4444", bg: "#450a0a", badge: "#fca5a5" };
    case "ELEVATED":
      return { border: "#f97316", bg: "#431407", badge: "#fdba74" };
    default:
      return { border: "#eab308", bg: "#422006", badge: "#fde047" };
  }
}

const RELATION_LABELS: Record<string, string> = {
  SAME_VA_PREFIX: "Chung đầu VA",
  SHARED_SCAM_SCRIPT: "Chung kịch bản lừa",
  SHARED_REPORTER_WAVE: "Cùng làn sóng báo cáo",
};

/**
 * Xây dựng nút & cạnh React Flow có bố cục tự động bằng `@dagrejs/dagre` (0% tự vẽ Canvas/SVG, EC-UX24).
 */
export function buildMuleGraphLayout(
  clusters: MuleCluster[],
  liveSignals: OpsThreatSignalEvent[],
  selectedNodeId: string | null
): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 42, ranksep: 90 });

  const rawNodes: Node[] = [];
  const rawEdges: Edge[] = [];
  const knownNodeIds = new Set<string>();

  for (const cluster of clusters) {
    const colors = severityColor(cluster.severity_level);
    const hubId = `cluster:${cluster.cluster_id}`;

    rawNodes.push({
      id: hubId,
      position: { x: 0, y: 0 },
      data: {
        label: `${cluster.impersonated_lender ?? "Chiến dịch ẩn danh"}\n${cluster.severity_level}${cluster.is_simulated_seed ? " · Mô phỏng" : ""}`,
        isClusterHub: true,
      },
      style: {
        width: NODE_WIDTH,
        borderRadius: 12,
        border: `2px solid ${colors.border}`,
        background: colors.bg,
        color: "#f8fafc",
        fontSize: 12,
        fontWeight: 700,
        padding: "10px 12px",
        whiteSpace: "pre-line",
      },
    });
    g.setNode(hubId, { width: NODE_WIDTH, height: NODE_HEIGHT });

    for (const mNode of cluster.nodes) {
      knownNodeIds.add(mNode.node_id);
      const isSelected = selectedNodeId === mNode.node_id;
      const quorumText = `${mNode.distinct_device_quorum} máy báo · ${Math.round(
        mNode.threat_confidence * 100
      )}%`;

      rawNodes.push({
        id: mNode.node_id,
        position: { x: 0, y: 0 },
        data: {
          label: `${mNode.masked_account_display}\n${quorumText} · ${mNode.simo_dossier_status}`,
          muleNodeId: mNode.node_id,
        },
        style: {
          width: NODE_WIDTH,
          borderRadius: 10,
          border: isSelected ? "2px solid #34d399" : "1px solid #475569",
          background: isSelected ? "#064e3b" : "#0f172a",
          color: "#f8fafc",
          fontSize: 12,
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          padding: "8px 10px",
          whiteSpace: "pre-line",
          cursor: "pointer",
        },
      });
      g.setNode(mNode.node_id, { width: NODE_WIDTH, height: NODE_HEIGHT });

      const hubEdgeId = `e:${hubId}->${mNode.node_id}`;
      rawEdges.push({
        id: hubEdgeId,
        source: hubId,
        target: mNode.node_id,
        animated: cluster.severity_level === "CRITICAL_WAVE",
        style: { stroke: colors.border, strokeWidth: 1.8 },
        markerEnd: { type: MarkerType.ArrowClosed, color: colors.border },
      });
      g.setEdge(hubId, mNode.node_id);
    }

    for (const link of cluster.links ?? []) {
      if (!knownNodeIds.has(link.source_node_id) || !knownNodeIds.has(link.target_node_id)) {
        continue;
      }
      const edgeId = `link:${link.source_node_id}->${link.target_node_id}:${link.relation}`;
      rawEdges.push({
        id: edgeId,
        source: link.source_node_id,
        target: link.target_node_id,
        label: RELATION_LABELS[link.relation] ?? link.relation,
        labelStyle: { fill: "#cbd5e1", fontSize: 10, fontWeight: 600 },
        labelBgStyle: { fill: "#0f172a", fillOpacity: 0.9 },
        style: { stroke: "#38bdf8", strokeDasharray: "4 3", strokeWidth: 1.5 },
      });
      g.setEdge(link.source_node_id, link.target_node_id);
    }
  }

  // Nảy thêm nút mới trực tiếp từ SSE ops.threat_signal nếu chưa có trong danh sách cụm
  for (const sig of liveSignals.slice(0, 8)) {
    const liveId = sig.mule_node_id ?? `live:${sig.signal_id}`;
    if (knownNodeIds.has(liveId)) continue;
    knownNodeIds.add(liveId);
    rawNodes.push({
      id: liveId,
      position: { x: 0, y: 0 },
      data: {
        label: `[LIVE] ${sig.masked_account_display ?? sig.kind}\n${sig.severity_level}`,
        muleNodeId: sig.mule_node_id ?? undefined,
      },
      style: {
        width: NODE_WIDTH,
        borderRadius: 10,
        border: "2px solid #22c55e",
        background: "#052e16",
        color: "#f0fdf4",
        fontSize: 12,
        fontWeight: 700,
        padding: "8px 10px",
        whiteSpace: "pre-line",
        cursor: sig.mule_node_id ? "pointer" : "default",
      },
    });
    g.setNode(liveId, { width: NODE_WIDTH, height: NODE_HEIGHT });
    if (sig.cluster_id && clusters.some((c) => c.cluster_id === sig.cluster_id)) {
      const src = `cluster:${sig.cluster_id}`;
      rawEdges.push({
        id: `live-edge:${sig.signal_id}`,
        source: src,
        target: liveId,
        animated: true,
        style: { stroke: "#22c55e", strokeWidth: 2 },
      });
      g.setEdge(src, liveId);
    }
  }

  dagre.layout(g);

  const positionedNodes = rawNodes.map((node) => {
    const pos = g.node(node.id);
    return {
      ...node,
      position: {
        x: (pos?.x ?? 0) - NODE_WIDTH / 2,
        y: (pos?.y ?? 0) - NODE_HEIGHT / 2,
      },
    };
  });

  return { nodes: positionedNodes, edges: rawEdges };
}

export function MuleNetworkFlow({
  clusters,
  liveSignals,
  selectedNodeId,
  onSelectMuleNode,
}: MuleNetworkFlowProps) {
  const { nodes, edges } = useMemo(
    () => buildMuleGraphLayout(clusters, liveSignals, selectedNodeId),
    [clusters, liveSignals, selectedNodeId]
  );

  return (
    <div
      data-testid="mule-network-flow"
      className="h-[420px] w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        onlyRenderVisibleElements
        nodesDraggable={false}
        onNodeClick={(_, node) => {
          const muleNodeId = (node.data as { muleNodeId?: string })?.muleNodeId;
          if (muleNodeId) {
            onSelectMuleNode(muleNodeId);
          }
        }}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#1e293b" gap={20} />
        <Controls className="!bg-slate-900 !border-slate-700 [&>button]:!bg-slate-900 [&>button]:!text-slate-100 [&>button]:!border-slate-700" />
        <MiniMap
          nodeColor={(n) =>
            (n.data as { isClusterHub?: boolean })?.isClusterHub ? "#ef4444" : "#38bdf8"
          }
          maskColor="rgba(2, 6, 23, 0.72)"
          className="!bg-slate-900 !border !border-slate-700"
        />
      </ReactFlow>
    </div>
  );
}
