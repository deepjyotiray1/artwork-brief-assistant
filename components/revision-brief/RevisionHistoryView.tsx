"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRightIcon,
  DownloadIcon,
  EyeIcon,
  HistoryIcon,
  SearchIcon,
} from "@/components/icons";
import { BriefPdfPreviewModal } from "@/components/revision-brief/BriefPdfPreviewModal";
import { useProjects } from "@/lib/projects-store";
import { downloadRevisionBriefPdf } from "@/lib/revision-brief-pdf";
import { revisionBriefStorage } from "@/lib/revision-brief-storage";
import type {
  BriefOverallStatus,
  StoredRevisionBrief,
} from "@/lib/revision-brief-types";

function overallBadgeClass(status: BriefOverallStatus): string {
  switch (status) {
    case "Approved":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "Rejected":
      return "border-rose-200 bg-rose-50 text-rose-700";
    case "Changes Requested":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "Partially Approved":
      return "border-blue-200 bg-blue-50 text-blue-700";
    case "Under Review":
      return "border-indigo-200 bg-indigo-50 text-indigo-700";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

export function RevisionHistoryView() {
  const { projects } = useProjects();
  const [records, setRecords] = useState<StoredRevisionBrief[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [previewBrief, setPreviewBrief] = useState<StoredRevisionBrief | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    revisionBriefStorage
      .loadAllProjectsHistory()
      .then((list) => {
        if (!cancelled) {
          setRecords(list);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRecords([]);
          setLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (projectFilter !== "all" && rec.projectId !== projectFilter) {
        return false;
      }
      if (statusFilter !== "all" && rec.overallStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        rec.overview.project_name.toLowerCase().includes(q) ||
        rec.overview.sku.toLowerCase().includes(q) ||
        rec.versionLabel.toLowerCase().includes(q) ||
        rec.overview.revision_summary.toLowerCase().includes(q) ||
        (rec.approvalRecord.approved_by ?? "").toLowerCase().includes(q)
      );
    });
  }, [records, projectFilter, statusFilter, searchQuery]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
              <HistoryIcon className="h-3 w-3" />
              Immutable Brief Archive
            </span>
            <span className="text-xs text-slate-500">
              {records.length} revision version{records.length === 1 ? "" : "s"} recorded
            </span>
          </div>
          <h2 className="text-lg font-semibold text-slate-900">
            Packaging Revision History &amp; Sign-Off Audit Trail
          </h2>
          <p className="text-xs text-slate-500">
            Inspect every generated and approved revision brief snapshot across all packaging projects. Approved revisions remain permanently immutable.
          </p>
        </div>

        <Link
          href="/intelligence/revision-briefs"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Open Revision Brief Engine
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="relative min-w-[220px] flex-1">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search SKU, version, summary, or approver..."
            className="h-8 w-full rounded-lg border border-slate-200 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by project"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
        >
          <option value="all">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.productName} ({p.sku})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
        >
          <option value="all">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Under Review">Under Review</option>
          <option value="Partially Approved">Partially Approved</option>
          <option value="Changes Requested">Changes Requested</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
        </select>
      </div>

      {!loaded ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading revision history...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center">
          <HistoryIcon className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-800">
            No revision brief snapshots found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Generate a Packaging Revision Brief from any project workspace to record versioned snapshots and approval audit logs here.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Version</th>
                  <th className="px-4 py-3">Project / SKU</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Changes / Unresolved</th>
                  <th className="px-4 py-3">Reviewer / Approver</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((rec) => {
                  const approvedCount = rec.instructions.filter(
                    (i) => i.item_status === "approved",
                  ).length;

                  return (
                    <tr key={rec.revisionId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {rec.versionLabel}
                        </span>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {rec.overview.current_version} →{" "}
                          {rec.overview.proposed_version}
                        </p>
                      </td>

                      <td className="max-w-[260px] px-4 py-3 align-top">
                        <p className="font-semibold text-slate-900">
                          {rec.overview.project_name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {rec.overview.sku}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">
                          {rec.overview.revision_summary}
                        </p>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${overallBadgeClass(
                            rec.overallStatus,
                          )}`}
                        >
                          {rec.overallStatus}
                        </span>
                        {rec.isOutdated && (
                          <p className="mt-1 text-[10px] font-medium text-amber-700">
                            Outdated vs latest inputs
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-slate-700">
                        <p>
                          {approvedCount} / {rec.instructions.length} approved
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {rec.unresolved_items.length} unresolved item(s)
                        </p>
                      </td>

                      <td className="px-4 py-3 align-top text-slate-700">
                        {rec.approvalRecord.approved_by ? (
                          <div>
                            <p className="font-semibold text-emerald-700">
                              {rec.approvalRecord.approved_by}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {rec.approvalRecord.approved_at?.slice(0, 10)}
                            </p>
                          </div>
                        ) : (
                          <span className="text-slate-500">
                            {rec.approvalRecord.reviewer_name || "Awaiting sign-off"}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top font-mono text-[11px] text-slate-500">
                        {rec.createdAt.replace("T", " ").slice(0, 16)}
                      </td>

                      <td className="px-4 py-3 text-right align-top">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewBrief(rec)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <EyeIcon className="h-3.5 w-3.5" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadRevisionBriefPdf(rec)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <DownloadIcon className="h-3.5 w-3.5" />
                          </button>
                          <Link
                            href={`/projects/${rec.projectId}/revision-brief`}
                            className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                          >
                            Open
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <BriefPdfPreviewModal
        brief={previewBrief}
        onClose={() => setPreviewBrief(null)}
      />
    </div>
  );
}
