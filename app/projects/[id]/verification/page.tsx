"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { QualityVerificationWorkspace } from "@/components/verification/QualityVerificationWorkspace";

function ProjectVerificationRouteInner() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params?.id === "string" ? params.id : "";
  return <QualityVerificationWorkspace lockedProjectId={projectId} />;
}

export default function ProjectVerificationPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <ProjectVerificationRouteInner />
    </Suspense>
  );
}
