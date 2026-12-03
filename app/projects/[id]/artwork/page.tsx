"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ArtworkAnalysisWorkspace } from "@/components/artwork/ArtworkAnalysisWorkspace";

function ProjectArtworkRouteInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const projectId = typeof params?.id === "string" ? params.id : "";
  const elementId = searchParams.get("elementId") ?? undefined;
  return (
    <ArtworkAnalysisWorkspace
      lockedProjectId={projectId}
      initialElementId={elementId}
    />
  );
}

export default function ProjectArtworkPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-[600px] animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <ProjectArtworkRouteInner />
    </Suspense>
  );
}
