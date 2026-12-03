"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ArtworkAnalysisWorkspace } from "@/components/artwork/ArtworkAnalysisWorkspace";

function ArtworkAnalysisRouteInner() {
  const searchParams = useSearchParams();
  const projectId = searchParams.get("projectId") ?? undefined;
  return <ArtworkAnalysisWorkspace initialProjectId={projectId} />;
}

export default function ArtworkAnalysisPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-[600px] animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <ArtworkAnalysisRouteInner />
    </Suspense>
  );
}
