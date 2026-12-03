"use client";

import { useMemo, useState } from "react";
import { PlusIcon, SearchIcon } from "@/components/icons";
import { ProjectsTable } from "@/components/ProjectsTable";
import type { ProjectStatus } from "@/lib/projects";
import { useProjects } from "@/lib/projects-store";

const STATUS_FILTERS: ("All" | ProjectStatus)[] = [
  "All",
  "In Progress",
  "Awaiting Approval",
  "Draft",
  "Completed",
];

export function AllProjectsView() {
  const { projects, openCreateModal } = useProjects();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | ProjectStatus>("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((project) => {
      if (statusFilter !== "All" && project.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        project.name.toLowerCase().includes(q) ||
        project.productName.toLowerCase().includes(q) ||
        project.sku.toLowerCase().includes(q) ||
        project.targetMarket.toLowerCase().includes(q)
      );
    });
  }, [projects, query, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Filter & Actions Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Packaging Revision Projects ({filtered.length})
          </h2>
          <p className="text-xs text-slate-500">
            Browse sample SKUs and new revision projects created during this session.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          Create New Revision
        </button>
      </div>

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by product, project, or SKU..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <ProjectsTable
          projects={filtered}
          emptyMessage="No projects match your current filter."
        />
      </div>
    </div>
  );
}
