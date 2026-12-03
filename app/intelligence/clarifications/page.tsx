"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ClarificationsWorkspace } from "@/components/clarifications/ClarificationsWorkspace";

function ClarificationsRouteInner() {
  const searchParams = useSearchParams();
  const projectId = searchParams.get("projectId") ?? undefined;
  return <ClarificationsWorkspace initialProjectId={projectId} />;
}

export default function ClarificationsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <ClarificationsRouteInner />
    </Suspense>
  );
}
