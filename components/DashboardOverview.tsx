"use client";

import Link from "next/link";
import {
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  FileTextIcon,
  FolderKanbanIcon,
  PlusIcon,
  SparklesIcon,
  UploadCloudIcon,
} from "@/components/icons";
import { ProjectsTable } from "@/components/ProjectsTable";
import type { ActivityEntry } from "@/lib/projects";
import { useProjects } from "@/lib/projects-store";

function ActivityDot({ type }: { type: ActivityEntry["type"] }) {
  switch (type) {
    case "created":
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-600">
          <PlusIcon className="h-3 w-3" />
        </span>
      );
    case "uploaded":
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-blue-600">
          <UploadCloudIcon className="h-3 w-3" />
        </span>
      );
    case "analyzed":
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 text-indigo-600">
          <SparklesIcon className="h-3 w-3" />
        </span>
      );
    case "approved":
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
          <CheckIcon className="h-3 w-3" />
        </span>
      );
  }
}

export function DashboardOverview() {
  const { projects, activities, openCreateModal } = useProjects();

  const totalProjects = projects.length;
  const activeRevisions = projects.filter(
    (p) => p.status === "In Progress" || p.status === "Draft",
  ).length;
  const pendingApprovals = projects.filter(
    (p) => p.status === "Awaiting Approval",
  ).length;
  const completedRevisions = projects.filter(
    (p) => p.status === "Completed",
  ).length;

  const stats = [
    {
      label: "Total Projects",
      value: totalProjects,
      hint: "Demo + session projects",
      icon: FolderKanbanIcon,
      accent: "text-slate-600 bg-slate-100",
    },
    {
      label: "Active Revisions",
      value: activeRevisions,
      hint: "In progress or draft setup",
      icon: ClockIcon,
      accent: "text-indigo-600 bg-indigo-50",
    },
    {
      label: "Pending Approvals",
      value: pendingApprovals,
      hint: "Awaiting stakeholder sign-off",
      icon: SparklesIcon,
      accent: "text-amber-600 bg-amber-50",
    },
    {
      label: "Completed Revisions",
      value: completedRevisions,
      hint: "Ready for prepress handoff",
      icon: CheckIcon,
      accent: "text-emerald-600 bg-emerald-50",
    },
  ];

  const recentProjects = projects.slice(0, 5);
  const firstProjectId = projects[0]?.id;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                <SparklesIcon className="h-3 w-3" />
                Packaging Revision Operations
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
                Demonstration Workspace
              </span>
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Welcome to PackChange AI
            </h2>
            <p className="text-sm text-slate-600">
              Transform packaging change requests into accurate, production-ready artwork revisions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800"
            >
              <PlusIcon className="h-4 w-4" />
              Create New Revision
            </button>
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
            >
              View All Projects
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Statistics Cards */}
      <section aria-label="Workspace statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">
                  {stat.label}
                </span>
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg ${stat.accent}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">
                {stat.value}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">{stat.hint}</p>
            </div>
          );
        })}
      </section>

      {/* Main Content Grid: Recent Projects + Sidebar Column (Quick Actions & Activity) */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Recent Projects Table */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Projects
              </h3>
              <p className="text-xs text-slate-500">
                Sample SKU revisions and projects created in this workspace.
              </p>
            </div>
            <Link
              href="/projects"
              className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-700"
            >
              View all →
            </Link>
          </div>

          <ProjectsTable projects={recentProjects} />
        </section>

        {/* Right Column: Quick Actions + Recent Activity */}
        <div className="space-y-6">
          {/* Quick Actions */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Quick Actions
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Start a revision or inspect existing workspace views.
            </p>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={openCreateModal}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left transition hover:border-indigo-200 hover:bg-indigo-50/50"
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white">
                    <PlusIcon className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    <span className="block text-xs font-semibold text-slate-900">
                      Create New Revision
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Set up SKU metadata &amp; market
                    </span>
                  </span>
                </span>
                <ArrowRightIcon className="h-3.5 w-3.5 text-slate-400" />
              </button>

              <Link
                href={firstProjectId ? `/projects/${firstProjectId}` : "/projects"}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 transition hover:border-slate-300 hover:bg-slate-50"
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-50 text-indigo-600">
                    <UploadCloudIcon className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    <span className="block text-xs font-semibold text-slate-900">
                      Upload Artwork
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Stage PDF &amp; spec inputs in workspace
                    </span>
                  </span>
                </span>
                <ArrowRightIcon className="h-3.5 w-3.5 text-slate-400" />
              </Link>

              <Link
                href="/intelligence/revision-briefs"
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 transition hover:border-slate-300 hover:bg-slate-50"
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-50 text-indigo-600">
                    <FileTextIcon className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    <span className="block text-xs font-semibold text-slate-900">
                      View Revision Briefs
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Includes live AI Brief Prototype
                    </span>
                  </span>
                </span>
                <ArrowRightIcon className="h-3.5 w-3.5 text-slate-400" />
              </Link>
            </div>
          </section>

          {/* Recent Activity */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Activity
              </h3>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                Demo log
              </span>
            </div>

            <ul className="mt-4 space-y-4">
              {activities.slice(0, 5).map((entry) => (
                <li key={entry.id} className="flex items-start gap-3">
                  <ActivityDot type={entry.type} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900">
                      {entry.title}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                      {entry.detail}
                    </p>
                    <p className="mt-1 text-[10px] font-medium text-slate-400">
                      {entry.timestamp}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
