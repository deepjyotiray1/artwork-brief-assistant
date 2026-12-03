"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ArtworkEditingWorkspace } from "@/components/artwork-editing/ArtworkEditingWorkspace";

function IntelligenceArtworkEditingInner() {
  const searchParams = useSearchParams();
  const initialProjectId = searchParams.get("projectId") ?? undefined;
  return <ArtworkEditingWorkspace initialProjectId={initialProjectId} />;
}

export default function ArtworkEditingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <IntelligenceArtworkEditingInner />
    </Suspense>
  );
}
