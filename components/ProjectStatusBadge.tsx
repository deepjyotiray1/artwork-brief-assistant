import type { ProjectStatus } from "@/lib/projects";

const STATUS_CONFIG: Record<
  ProjectStatus,
  { badge: string; dot: string }
> = {
  "In Progress": {
    badge: "border-indigo-200 bg-indigo-50 text-indigo-700",
    dot: "bg-indigo-600",
  },
  "Awaiting Approval": {
    badge: "border-amber-200 bg-amber-50 text-amber-800",
    dot: "bg-amber-500",
  },
  Completed: {
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-600",
  },
  Draft: {
    badge: "border-slate-200 bg-slate-100 text-slate-700",
    dot: "bg-slate-400",
  },
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {status}
    </span>
  );
}
