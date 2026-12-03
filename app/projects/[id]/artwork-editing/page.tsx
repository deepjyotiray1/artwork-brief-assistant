"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { ArtworkEditingWorkspace } from "@/components/artwork-editing/ArtworkEditingWorkspace";

function ProjectArtworkEditingRouteInner() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params?.id === "string" ? params.id : "";
  return <ArtworkEditingWorkspace lockedProjectId={projectId} />;
}

export default function ProjectArtworkEditingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <ProjectArtworkEditingRouteInner />
    </Suspense>
  );
}
