import { Suspense } from "react";
import { ProjectWorkspace } from "@/components/ProjectWorkspace";

function ProjectWorkspaceFallback() {
  return (
    <div className="space-y-6">
      <div className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white p-6" />
      <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white p-6" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="h-60 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-60 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-60 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    </div>
  );
}

export default function ProjectDetailPage() {
  return (
    <Suspense fallback={<ProjectWorkspaceFallback />}>
      <ProjectWorkspace />
    </Suspense>
  );
}
