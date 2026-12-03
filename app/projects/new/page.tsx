"use client";

import { useRouter } from "next/navigation";
import { CreateProjectForm } from "@/components/CreateProjectForm";
import { SparklesIcon } from "@/components/icons";

export default function NewRevisionPage() {
  const router = useRouter();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-6 py-5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
            <SparklesIcon className="h-3 w-3" />
            New Revision Project
          </span>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">
            Create New Revision
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Define product and SKU metadata to initialize your PackChange AI revision workspace.
          </p>
        </div>

        <div className="p-6">
          <CreateProjectForm onCancel={() => router.push("/projects")} />
        </div>
      </div>
    </div>
  );
}
