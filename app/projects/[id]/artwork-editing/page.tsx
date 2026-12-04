"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ArtworkEditingWorkspace } from "@/components/artwork-editing/ArtworkEditingWorkspace";

function ProjectArtworkEditingRouteInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const projectId = typeof params?.id === "string" ? params.id : "";
  const rawTab = searchParams.get("tab");
  const initialTab =
    rawTab === "editor" ||
    rawTab === "comparison" ||
    rawTab === "details" ||
    rawTab === "history"
      ? rawTab
      : undefined;
  const initialElementId = searchParams.get("elementId") ?? undefined;
  return (
    <ArtworkEditingWorkspace
      lockedProjectId={projectId}
      initialTab={initialTab}
      initialElementId={initialElementId}
    />
  );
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
