"use client";

import { useEffect } from "react";
import { CreateProjectForm } from "@/components/CreateProjectForm";
import { SparklesIcon, XIcon } from "@/components/icons";
import { useProjects } from "@/lib/projects-store";

export function CreateProjectModal() {
  const { isCreateModalOpen, closeCreateModal } = useProjects();

  useEffect(() => {
    if (!isCreateModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCreateModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCreateModalOpen, closeCreateModal]);

  if (!isCreateModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
        onClick={closeCreateModal}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
              <SparklesIcon className="h-3 w-3" />
              New Revision Project
            </span>
            <h2
              id="create-project-modal-title"
              className="mt-0.5 text-base font-semibold text-slate-900"
            >
              Create New Revision
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Initialize a packaging revision workspace before uploading artwork and specs.
            </p>
          </div>
          <button
            type="button"
            onClick={closeCreateModal}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          <CreateProjectForm
            onCancel={closeCreateModal}
            onSuccess={() => closeCreateModal()}
          />
        </div>
      </div>
    </div>
  );
}
