"use client";

import Link from "next/link";
import { ArrowRightIcon } from "@/components/icons";
import { ProjectStatusBadge } from "@/components/ProjectStatusBadge";
import type { RevisionProject } from "@/lib/projects";

interface ProjectsTableProps {
  projects: RevisionProject[];
  emptyMessage?: string;
}

export function ProjectsTable({
  projects,
  emptyMessage = "No revision projects yet. Create a new revision to get started.",
}: ProjectsTableProps) {
  if (projects.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
        <p className="text-sm font-medium text-slate-700">{emptyMessage}</p>
        <Link
          href="/projects/new"
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
        >
          + Create New Revision
        </Link>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
        <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-4 py-3">Project / Product</th>
            <th className="px-4 py-3">SKU</th>
            <th className="px-4 py-3">Current Version</th>
            <th className="px-4 py-3">Last Updated</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {projects.map((project) => (
            <tr
              key={project.id}
              className="transition-colors hover:bg-slate-50/70"
            >
              <td className="px-4 py-3.5">
                <div className="flex items-center gap-2">
                  <Link
                    href={`/projects/${project.id}`}
                    className="font-semibold text-slate-900 hover:text-indigo-600"
                  >
                    {project.productName}
                  </Link>
                  {project.isDemo && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                      Demo
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{project.name}</p>
              </td>
              <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-slate-700">
                {project.sku}
              </td>
              <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-slate-600">
                {project.currentVersion}
              </td>
              <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500">
                {project.lastUpdated}
              </td>
              <td className="whitespace-nowrap px-4 py-3.5">
                <ProjectStatusBadge status={project.status} />
              </td>
              <td className="whitespace-nowrap px-4 py-3.5 text-right">
                <Link
                  href={`/projects/${project.id}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                >
                  Open
                  <ArrowRightIcon className="h-3 w-3" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
