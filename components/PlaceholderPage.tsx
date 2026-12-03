import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRightIcon, SparklesIcon } from "@/components/icons";

interface PlaceholderPageProps {
  badge: string;
  title: string;
  description: string;
  plannedCapabilities: string[];
  secondaryAction?: ReactNode;
}

export function PlaceholderPage({
  badge,
  title,
  description,
  plannedCapabilities,
  secondaryAction,
}: PlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              <SparklesIcon className="h-3 w-3" />
              {badge}
            </span>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              {title}
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              {description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {secondaryAction}
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              View Projects
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="mt-6 border-t border-slate-100 pt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Planned Module Capabilities
          </h3>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {plannedCapabilities.map((item) => (
              <li
                key={item}
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-xs font-medium text-slate-700"
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
