"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ArrowRightIcon } from "@/components/icons";
import { RevisionBriefWorkspace } from "@/components/revision-brief/RevisionBriefWorkspace";

function IntelligenceRevisionBriefsInner() {
  const searchParams = useSearchParams();
  const initialProjectId = searchParams.get("projectId") ?? undefined;

  return (
    <div className="space-y-4">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
        <span>
          PackChange AI Module 7 generates project-linked structured Revision Briefs and PDF exports from your Artwork Analysis, Change Impact, and Clarifications.
        </span>
        <Link
          href="/brief-assistant"
          className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
        >
          Open Quick Brief Assistant
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
      </div>
      <RevisionBriefWorkspace initialProjectId={initialProjectId} />
    </div>
  );
}

export default function RevisionBriefsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <IntelligenceRevisionBriefsInner />
    </Suspense>
  );
}
