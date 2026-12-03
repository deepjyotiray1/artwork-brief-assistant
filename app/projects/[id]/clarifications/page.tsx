"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { ClarificationsWorkspace } from "@/components/clarifications/ClarificationsWorkspace";

function ProjectClarificationsRouteInner() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params?.id === "string" ? params.id : "";
  return <ClarificationsWorkspace lockedProjectId={projectId} />;
}

export default function ProjectClarificationsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <ProjectClarificationsRouteInner />
    </Suspense>
  );
}
