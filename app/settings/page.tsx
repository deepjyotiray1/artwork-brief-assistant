"use client";

import { useState } from "react";
import { CheckIcon, SettingsIcon } from "@/components/icons";
import { useProjects } from "@/lib/projects-store";

export default function SettingsPage() {
  const { projects, resetDemoData } = useProjects();
  const [didReset, setDidReset] = useState(false);

  const handleReset = () => {
    resetDemoData();
    setDidReset(true);
    setTimeout(() => setDidReset(false), 3000);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <SettingsIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Workspace Settings
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Configuration and temporary persistence controls for the PackChange AI demonstration workspace.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4 border-t border-slate-100 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Temporary Browser Persistence
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Projects created in this UI are stored locally in{" "}
                <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] ring-1 ring-slate-200">
                  localStorage
                </code>{" "}
                ({projects.length} projects currently loaded). No external database is connected yet.
              </p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              {didReset ? (
                <>
                  <CheckIcon className="h-3.5 w-3.5 text-emerald-600" />
                  Demo Data Restored
                </>
              ) : (
                "Reset Demo Projects"
              )}
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="text-xs font-semibold text-slate-900">
              Gemini AI Integration
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              The existing Gemini 4-stage pipeline endpoints (
              <code className="font-mono text-[11px]">/api/extract-artwork</code>,{" "}
              <code className="font-mono text-[11px]">/api/extract-changes</code>,{" "}
              <code className="font-mono text-[11px]">/api/analyze</code>,{" "}
              <code className="font-mono text-[11px]">/api/finalize</code>) remain preserved and configured server-side via{" "}
              <code className="font-mono text-[11px]">GEMINI_API_KEY</code> and{" "}
              <code className="font-mono text-[11px]">GEMINI_MODEL</code>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
