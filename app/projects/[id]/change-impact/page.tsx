"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { ChangeImpactWorkspace } from "@/components/change-impact/ChangeImpactWorkspace";

function ProjectChangeImpactRouteInner() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params?.id === "string" ? params.id : "";
  return <ChangeImpactWorkspace lockedProjectId={projectId} />;
}

export default function ProjectChangeImpactPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <ProjectChangeImpactRouteInner />
    </Suspense>
  );
}
