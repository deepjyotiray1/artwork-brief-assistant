"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType, SVGProps } from "react";
import {
  EditIcon,
  FileTextIcon,
  FolderKanbanIcon,
  GitCompareIcon,
  HelpCircleIcon,
  HistoryIcon,
  LayersIcon,
  LayoutDashboardIcon,
  PlusCircleIcon,
  ScanSearchIcon,
  SettingsIcon,
  ShieldCheckIcon,
  SparklesIcon,
  XIcon,
} from "@/components/icons";

interface NavItem {
  label: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  isAi?: boolean;
  matchExact?: boolean;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: "WORKSPACE",
    items: [
      {
        label: "Overview",
        href: "/",
        icon: LayoutDashboardIcon,
        matchExact: true,
      },
      {
        label: "All Projects",
        href: "/projects",
        icon: FolderKanbanIcon,
      },
      {
        label: "New Revision",
        href: "/projects/new",
        icon: PlusCircleIcon,
        matchExact: true,
      },
    ],
  },
  {
    heading: "INTELLIGENCE",
    items: [
      {
        label: "Artwork Analysis",
        href: "/intelligence/artwork-analysis",
        icon: ScanSearchIcon,
        isAi: true,
      },
      {
        label: "Change Impact",
        href: "/intelligence/change-impact",
        icon: GitCompareIcon,
        isAi: true,
      },
      {
        label: "Clarifications",
        href: "/intelligence/clarifications",
        icon: HelpCircleIcon,
        isAi: true,
      },
      {
        label: "Revision Briefs",
        href: "/intelligence/revision-briefs",
        icon: FileTextIcon,
        isAi: true,
      },
      {
        label: "Artwork Editing",
        href: "/intelligence/artwork-editing",
        icon: EditIcon,
        isAi: true,
      },
    ],
  },
  {
    heading: "QUALITY",
    items: [
      {
        label: "Verification",
        href: "/quality/verification",
        icon: ShieldCheckIcon,
      },
      {
        label: "Revision History",
        href: "/quality/revision-history",
        icon: HistoryIcon,
      },
    ],
  },
  {
    heading: "SETTINGS",
    items: [
      {
        label: "Settings",
        href: "/settings",
        icon: SettingsIcon,
      },
    ],
  },
];

interface AppSidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

export function AppSidebar({ isMobileOpen, onCloseMobile }: AppSidebarProps) {
  const pathname = usePathname();

  const isActive = (item: NavItem) => {
    if (item.matchExact) return pathname === item.href;
    if (item.href === "/projects") {
      return (
        pathname === "/projects" ||
        (pathname.startsWith("/projects/") && pathname !== "/projects/new")
      );
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-5">
        <Link
          href="/"
          onClick={onCloseMobile}
          className="flex items-center gap-2.5 focus:outline-none"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs">
            <LayersIcon className="h-4 w-4 text-indigo-300" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-slate-900">
                PackChange AI
              </span>
            </div>
            <p className="truncate text-[11px] font-medium text-slate-500">
              Packaging Revision Intelligence
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav
        aria-label="Sidebar navigation"
        className="flex-1 space-y-6 overflow-y-auto px-3 py-5"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="px-2.5 text-[11px] font-semibold tracking-wider text-slate-400">
              {group.heading}
            </p>
            <ul className="mt-2 space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onCloseMobile}
                      className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                        active
                          ? item.isAi
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-slate-100 text-slate-900"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? item.isAi
                                ? "text-indigo-600"
                                : "text-slate-900"
                              : item.isAi
                                ? "text-indigo-500/80 group-hover:text-indigo-600"
                                : "text-slate-400 group-hover:text-slate-700"
                          }`}
                        />
                        <span>{item.label}</span>
                      </span>
                      {item.isAi && (
                        <span
                          className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            active
                              ? "bg-indigo-100 text-indigo-700"
                              : "bg-indigo-50 text-indigo-600"
                          }`}
                        >
                          <SparklesIcon className="h-2.5 w-2.5" />
                          AI
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer status / Gemini Prototype Shortcut */}
      <div className="shrink-0 border-t border-slate-200 p-3">
        <Link
          href="/brief-assistant"
          onClick={onCloseMobile}
          className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
            pathname === "/brief-assistant"
              ? "border-indigo-300 bg-indigo-50 text-indigo-800"
              : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/50"
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            <SparklesIcon className="h-3.5 w-3.5 text-indigo-600" />
            AI Brief Prototype
          </span>
          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 ring-1 ring-indigo-200">
            Live
          </span>
        </Link>
        <p className="mt-2 px-1 text-[11px] text-slate-400">
          Esko AIForge Hackathon • Foundation
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block print:hidden">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden print:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
