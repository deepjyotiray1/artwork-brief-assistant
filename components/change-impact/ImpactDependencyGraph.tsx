"use client";

import type {
  ChangeImpactFinding,
  ImpactConflict,
  ImpactMissingInfo,
  ParsedChangeRequestItem,
} from "@/lib/change-impact-types";

interface ImpactDependencyGraphProps {
  requests: ParsedChangeRequestItem[];
  findings: ChangeImpactFinding[];
  conflicts: ImpactConflict[];
  missingInfo: ImpactMissingInfo[];
  selectedFindingId: string | null;
  onSelectFinding: (finding: ChangeImpactFinding) => void;
}

interface PositionedNode {
  id: string;
  col: 0 | 1 | 2 | 3;
  x: number;
  y: number;
}

const COL_X = [20, 290, 560, 830] as const;
const NODE_W = 220;
const NODE_H = 66;
const ROW_GAP = 16;
const TOP_PAD = 44;

export function ImpactDependencyGraph({
  requests,
  findings,
  conflicts,
  missingInfo,
  selectedFindingId,
  onSelectFinding,
}: ImpactDependencyGraphProps) {
  const directFindings = findings.filter((f) => f.change_type === "direct");
  const impliedFindings = findings.filter((f) => f.change_type !== "direct");

  type VerificationItem =
    | { kind: "conflict"; id: string; title: string; sub: string; relatedIds: string[] }
    | { kind: "missing"; id: string; title: string; sub: string; relatedIds: string[] }
    | { kind: "review"; id: string; title: string; sub: string; relatedIds: string[]; finding: ChangeImpactFinding };

  const verificationItems: VerificationItem[] = [
    ...conflicts.map((c) => ({
      kind: "conflict" as const,
      id: c.id,
      title: c.title,
      sub: `Conflict (${c.severity})`,
      relatedIds: c.related_finding_ids,
    })),
    ...missingInfo.map((m) => ({
      kind: "missing" as const,
      id: m.id,
      title: m.title,
      sub: "Missing Info",
      relatedIds: m.related_finding_ids,
    })),
    ...findings
      .filter(
        (f) =>
          f.requires_human_verification &&
          f.human_decision !== "confirmed" &&
          f.human_decision !== "rejected",
      )
      .slice(0, 8)
      .map((f) => ({
        kind: "review" as const,
        id: `REV-${f.id}`,
        title: f.element_name,
        sub: "Human Verification Required",
        relatedIds: [f.id],
        finding: f,
      })),
  ];

  const maxRows = Math.max(
    1,
    requests.length,
    directFindings.length,
    impliedFindings.length,
    verificationItems.length,
  );
  const svgHeight = TOP_PAD + maxRows * (NODE_H + ROW_GAP) + 24;
  const svgWidth = 1070;

  const nodePositions = new Map<string, PositionedNode>();

  requests.forEach((r, idx) => {
    nodePositions.set(r.id, {
      id: r.id,
      col: 0,
      x: COL_X[0],
      y: TOP_PAD + idx * (NODE_H + ROW_GAP),
    });
  });
  directFindings.forEach((f, idx) => {
    nodePositions.set(f.id, {
      id: f.id,
      col: 1,
      x: COL_X[1],
      y: TOP_PAD + idx * (NODE_H + ROW_GAP),
    });
  });
  impliedFindings.forEach((f, idx) => {
    nodePositions.set(f.id, {
      id: f.id,
      col: 2,
      x: COL_X[2],
      y: TOP_PAD + idx * (NODE_H + ROW_GAP),
    });
  });
  verificationItems.forEach((v, idx) => {
    nodePositions.set(v.id, {
      id: v.id,
      col: 3,
      x: COL_X[3],
      y: TOP_PAD + idx * (NODE_H + ROW_GAP),
    });
  });

  // Build connecting edges
  const edges: {
    key: string;
    from: PositionedNode;
    to: PositionedNode;
    stroke: string;
    dashed?: boolean;
  }[] = [];

  for (const f of directFindings) {
    if (f.parent_request_id) {
      const from = nodePositions.get(f.parent_request_id);
      const to = nodePositions.get(f.id);
      if (from && to) {
        edges.push({
          key: `${from.id}->${to.id}`,
          from,
          to,
          stroke: "#4f46e5",
        });
      }
    }
  }

  for (const f of impliedFindings) {
    const parentNode =
      (f.parent_finding_id && nodePositions.get(f.parent_finding_id)) ||
      (f.parent_request_id && nodePositions.get(f.parent_request_id));
    const to = nodePositions.get(f.id);
    if (parentNode && to) {
      edges.push({
        key: `${parentNode.id}->${to.id}`,
        from: parentNode,
        to,
        stroke: "#9333ea",
        dashed: true,
      });
    }
  }

  for (const v of verificationItems) {
    const to = nodePositions.get(v.id);
    if (!to) continue;
    for (const relId of v.relatedIds) {
      const from = nodePositions.get(relId);
      if (from) {
        edges.push({
          key: `${from.id}->${to.id}`,
          from,
          to,
          stroke: v.kind === "conflict" ? "#e11d48" : "#d97706",
          dashed: true,
        });
      }
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Visual Dependency Impact Graph
          </h3>
          <p className="text-xs text-slate-500">
            Trace how original email requests propagate to primary artwork elements, implied dependencies, and required verifications.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
            Original Request
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
            Direct Artwork Element
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-purple-600" />
            Implied Dependency
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Unresolved / Verification
          </span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-100 bg-slate-50/70 p-2">
        <div
          className="relative"
          style={{ width: `${svgWidth}px`, height: `${svgHeight}px` }}
        >
          {/* Column Headers */}
          {[
            { label: `1. Original Request (${requests.length})`, x: COL_X[0] },
            {
              label: `2. Primary Artwork (${directFindings.length})`,
              x: COL_X[1],
            },
            {
              label: `3. Dependent Elements (${impliedFindings.length})`,
              x: COL_X[2],
            },
            {
              label: `4. Required Verification (${verificationItems.length})`,
              x: COL_X[3],
            },
          ].map((col) => (
            <div
              key={col.label}
              style={{ left: `${col.x}px`, width: `${NODE_W}px` }}
              className="absolute top-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
            >
              {col.label}
            </div>
          ))}

          {/* SVG Connectors */}
          <svg
            width={svgWidth}
            height={svgHeight}
            className="pointer-events-none absolute inset-0"
          >
            {edges.map((edge) => {
              const x1 = edge.from.x + NODE_W;
              const y1 = edge.from.y + NODE_H / 2;
              const x2 = edge.to.x;
              const y2 = edge.to.y + NODE_H / 2;
              const midX = (x1 + x2) / 2;
              const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
              return (
                <path
                  key={edge.key}
                  d={d}
                  fill="none"
                  stroke={edge.stroke}
                  strokeWidth={1.75}
                  strokeOpacity={0.55}
                  strokeDasharray={edge.dashed ? "5 4" : undefined}
                />
              );
            })}
          </svg>

          {/* Column 1: Requests */}
          {requests.map((req) => {
            const pos = nodePositions.get(req.id);
            if (!pos) return null;
            return (
              <div
                key={req.id}
                style={{
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  width: `${NODE_W}px`,
                  height: `${NODE_H}px`,
                }}
                className="absolute flex flex-col justify-center rounded-lg border border-indigo-200 bg-indigo-50/90 px-3 py-2 shadow-xs"
              >
                <span className="font-mono text-[10px] font-semibold text-indigo-700">
                  {req.id} • {req.action}
                </span>
                <span className="truncate text-xs font-semibold text-slate-900">
                  {req.title}
                </span>
              </div>
            );
          })}

          {/* Column 2: Direct Findings */}
          {directFindings.map((f) => {
            const pos = nodePositions.get(f.id);
            if (!pos) return null;
            const selected = f.id === selectedFindingId;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectFinding(f)}
                style={{
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  width: `${NODE_W}px`,
                  height: `${NODE_H}px`,
                }}
                className={`absolute flex flex-col justify-center rounded-lg border px-3 py-2 text-left shadow-xs transition ${
                  selected
                    ? "border-blue-600 bg-blue-50 ring-2 ring-blue-500/40"
                    : "border-blue-200 bg-white hover:border-blue-400"
                }`}
              >
                <span className="font-mono text-[10px] font-semibold text-blue-700">
                  {f.id} • {f.artwork_panel}
                </span>
                <span className="truncate text-xs font-semibold text-slate-900">
                  {f.element_name}
                </span>
              </button>
            );
          })}

          {/* Column 3: Implied / Review Findings */}
          {impliedFindings.map((f) => {
            const pos = nodePositions.get(f.id);
            if (!pos) return null;
            const selected = f.id === selectedFindingId;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectFinding(f)}
                style={{
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  width: `${NODE_W}px`,
                  height: `${NODE_H}px`,
                }}
                className={`absolute flex flex-col justify-center rounded-lg border px-3 py-2 text-left shadow-xs transition ${
                  selected
                    ? "border-purple-600 bg-purple-50 ring-2 ring-purple-500/40"
                    : "border-purple-200 bg-white hover:border-purple-400"
                }`}
              >
                <span className="font-mono text-[10px] font-semibold text-purple-700">
                  {f.id} • {f.dependency_category}
                </span>
                <span className="truncate text-xs font-semibold text-slate-900">
                  {f.element_name}
                </span>
              </button>
            );
          })}

          {/* Column 4: Required Verification */}
          {verificationItems.map((v) => {
            const pos = nodePositions.get(v.id);
            if (!pos) return null;
            const isConflict = v.kind === "conflict";
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  if (v.kind === "review") {
                    onSelectFinding(v.finding);
                  }
                }}
                style={{
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  width: `${NODE_W}px`,
                  height: `${NODE_H}px`,
                }}
                className={`absolute flex flex-col justify-center rounded-lg border px-3 py-2 text-left shadow-xs transition ${
                  isConflict
                    ? "border-rose-200 bg-rose-50/90 hover:border-rose-400"
                    : "border-amber-200 bg-amber-50/90 hover:border-amber-400"
                }`}
              >
                <span
                  className={`font-mono text-[10px] font-semibold ${
                    isConflict ? "text-rose-700" : "text-amber-800"
                  }`}
                >
                  {v.sub}
                </span>
                <span className="truncate text-xs font-semibold text-slate-900">
                  {v.title}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
